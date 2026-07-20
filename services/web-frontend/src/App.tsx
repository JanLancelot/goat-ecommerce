import { useState, useEffect, useRef } from 'react'
import { gql } from '@apollo/client'
import { useQuery, useMutation } from '@apollo/client/react'
import { motion, AnimatePresence } from 'framer-motion'
import { login, logout, getUserInfo } from './keycloak.ts'
import { 
  Search, ShoppingBag, Sparkles, CheckCircle2, 
  RefreshCw, Terminal, ArrowRight, Database, 
  Layers, ArrowLeft, Heart, Check, TrendingUp,
  Lock, ShieldAlert
} from 'lucide-react'

// --- GraphQL Query & Mutation Definitions ---
const GET_RECOMMENDATIONS = gql`
  query GetRecommendations($query: String!, $limit: Int) {
    recommendations(query: $query, limit: $limit) {
      id
      name
      score
      description
    }
  }
`

const REGISTER_USER = gql`
  mutation RegisterUser($id: ID!, $email: String!, $name: String!) {
    registerUser(id: $id, email: $email, name: $name) {
      id
      name
      email
    }
  }
`

const CREATE_ORDER = gql`
  mutation CreateOrder($userId: String!, $itemId: String!, $price: Float!, $sellerId: String) {
    createOrder(userId: $userId, itemId: $itemId, price: $price, sellerId: $sellerId) {
      orderId
      status
    }
  }
`

const GET_ORDER = gql`
  query GetOrder($orderId: ID!) {
    order(orderId: $orderId) {
      orderId
      userId
      itemId
      price
      status
    }
  }
`

const RECEIVE_ITEM = gql`
  mutation ReceiveItem($orderId: String!) {
    receiveItem(orderId: $orderId)
  }
`

const SUBMIT_INSPECTION = gql`
  mutation SubmitInspection($orderId: String!, $decision: String!, $checklist: [String!]!, $photoUrl: String!) {
    submitInspection(orderId: $orderId, decision: $decision, checklist: $checklist, photoUrl: $photoUrl) {
      id
      status
    }
  }
`

const GET_INSPECTIONS = gql`
  query GetInspections {
    inspections {
      id
      orderId
      itemId
      status
      checklist
      photoUrl
      decision
    }
  }
`

const GET_CATALOG = gql`
  query GetCatalog {
    products {
      id
      name
      brand
      model
      colorway
      category
      description
      image
      skus {
        id
        productId
        size
        price
        inventoryCount
      }
    }
  }
`

const PLACE_BID = gql`
  mutation PlaceBid($userId: String!, $skuId: String!, $price: Float!) {
    placeBid(userId: $userId, skuId: $skuId, price: $price) {
      id
      price
      status
    }
  }
`

const PLACE_ASK = gql`
  mutation PlaceAsk($userId: String!, $skuId: String!, $price: Float!) {
    placeAsk(userId: $userId, skuId: $skuId, price: $price) {
      id
      price
      status
    }
  }
`

const GET_ACTIVE_BIDS = gql`
  query GetActiveBids($skuId: String!) {
    activeBids(skuId: $skuId) {
      id
      price
      userId
      createdAt
    }
  }
`

const GET_ACTIVE_ASKS = gql`
  query GetActiveAsks($skuId: String!) {
    activeAsks(skuId: $skuId) {
      id
      price
      userId
      createdAt
    }
  }
`

const CREATE_HOLD = gql`
  mutation CreateHold($userId: String!, $skuId: String!, $durationSec: Int!) {
    createHold(userId: $userId, skuId: $skuId, durationSec: $durationSec) {
      success
      holdId
      expiresAt
      error
    }
  }
`

const RELEASE_HOLD = gql`
  mutation ReleaseHold($userId: String!, $skuId: String!) {
    releaseHold(userId: $userId, skuId: $skuId)
  }
`

const GET_LIVE_STOCK = gql`
  query GetLiveStock($skuId: String!) {
    liveStock(skuId: $skuId)
  }
`

/*
interface SneakerProduct {
  id: number
  name: string
  desc: string
  price: number
  image: string
  simScore?: number
  isHero?: boolean
}
*/

/*
const PRODUCTS: SneakerProduct[] = [
  {
    id: 2,
    name: "Adidas Yeezy Boost 350 V2",
    desc: "Comfortable lifestyle sneakers designed by Kanye West, primeknit upper",
    price: 220.00,
    image: "https://images.unsplash.com/photo-1584735935682-2f2b69dff9d2?q=80&w=600",
    isHero: true
  },
  {
    id: 1,
    name: "Nike Air Jordan 1 Retro High",
    desc: "Classic basketball high top sneakers in red and black colorway",
    price: 180.00,
    image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=600"
  },
  {
    id: 3,
    name: "Nike Air Force 1 Low",
    desc: "Iconic low top white leather shoes, comfortable street style staple",
    price: 110.00,
    image: "https://images.unsplash.com/photo-1608231387042-66d1773070a5?q=80&w=600"
  },
  {
    id: 5,
    name: "Jordan 4 Retro Military Blue",
    desc: "Retro style Jordans with blue accents and mesh panels",
    price: 210.00,
    image: "https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?q=80&w=600"
  },
  {
    id: 6,
    name: "Nike Air Mag",
    desc: "Futuristic self-lacing high tops from Back to the Future Part II (declines payment)",
    price: 999.00,
    image: "https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?q=80&w=600"
  },
  {
    id: 4,
    name: "Supreme Box Logo Hoodie Black",
    desc: "Limited drop supreme streetwear item, heavyweight cotton fleece",
    price: 160.00,
    image: "https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?q=80&w=600"
  }
]
*/

interface LogEntry {
  id: string
  time: string
  source: 'GATEWAY' | 'ORDER-SRV' | 'PAYMENT-SRV' | 'TEMPORAL' | 'KAFKA' | 'AUTH' | 'CATALOG-SRV'
  message: string
  type: 'info' | 'success' | 'warn' | 'error'
}

export default function App() {
  const [currentView, setCurrentView] = useState<'home' | 'product' | 'checkout' | 'seller' | 'ops'>('home')
  const [selectedProduct, setSelectedProduct] = useState<any>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedSize, setSelectedSize] = useState<string | null>(null)
  const [selectedSkuPrice, setSelectedSkuPrice] = useState<number | null>(null)
  const [bidAmount, setBidAmount] = useState<string>('')
  const [askAmount, setAskAmount] = useState<string>('')
  const [showBidForm, setShowBidForm] = useState<boolean>(false)
  const [showAskForm, setShowAskForm] = useState<boolean>(false)
  
  // Custom auth profile setup
  const [selectedUser, setSelectedUser] = useState('user_graphql')
  const [userName, setUserName] = useState('Jan Lancelot')
  const [isRegistering, setIsRegistering] = useState(false)
  const [stripeAccountId, setStripeAccountId] = useState<string | null>(
    localStorage.getItem('driplock_stripe_account_id')
  )

  const handleStripeOnboard = () => {
    const randomId = `acct_1NJ2` + Math.random().toString(36).substring(2, 10).toUpperCase()
    localStorage.setItem('driplock_stripe_account_id', randomId)
    setStripeAccountId(randomId)
    addLog('PAYMENT-SRV', `Seller Stripe Connect account generated: ${randomId}`, 'success')
  }

  const handleStripeDisconnect = () => {
    localStorage.removeItem('driplock_stripe_account_id')
    setStripeAccountId(null)
    addLog('PAYMENT-SRV', `Seller Stripe Connect account disconnected.`, 'info')
  }

  // Checkout states
  const [activeOrder, setActiveOrder] = useState<string | null>(null)
  const [activeOrderPrice, setActiveOrderPrice] = useState<number>(0)
  const [checkoutStep, setCheckoutStep] = useState<number>(0)
  const [logs, setLogs] = useState<LogEntry[]>([])
  
  const terminalEndRef = useRef<HTMLDivElement>(null)

  // Inventory Hold countdown tracking
  const [holdExpiresAt, setHoldExpiresAt] = useState<string | null>(null)
  const [holdTimeLeft, setHoldTimeLeft] = useState<number>(0)
  const [holdActive, setHoldActive] = useState<boolean>(false)

  useEffect(() => {
    if (!holdActive || !holdExpiresAt) {
      setHoldTimeLeft(0)
      return
    }

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.round((new Date(holdExpiresAt).getTime() - Date.now()) / 1000))
      setHoldTimeLeft(remaining)

      if (remaining <= 0) {
        setHoldActive(false)
        setHoldExpiresAt(null)
        clearInterval(interval)
        addLog('GATEWAY', 'Secure inventory hold expired. Releasing reservation back to pool.', 'warn')
        alert('Your inventory hold has expired. Please select the size and try again!')
        setCurrentView('product')
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [holdActive, holdExpiresAt])

  // Countdown timer for Hero Sneaker Drop
  const [timeLeft, setTimeLeft] = useState({ hrs: 4, mins: 12, secs: 28 })
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev.secs > 0) return { ...prev, secs: prev.secs - 1 }
        if (prev.mins > 0) return { ...prev, mins: prev.mins - 1, secs: 59 }
        if (prev.hrs > 0) return { hrs: prev.hrs - 1, mins: 59, secs: 59 }
        clearInterval(timer)
        return prev
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  // --- GraphQL Queries ---
  const { data: recData, loading: recLoading } = useQuery(GET_RECOMMENDATIONS, {
    variables: { query: searchQuery || 'Yeezy', limit: 4 },
    skip: !searchQuery && currentView !== 'home',
  })

  const { data: orderData, startPolling, stopPolling } = useQuery(GET_ORDER, {
    variables: { orderId: activeOrder || '' },
    skip: !activeOrder,
    pollInterval: 800,
  })

  const { data: inspectionsData } = useQuery(GET_INSPECTIONS, {
    pollInterval: 1000,
  })

  const { data: catalogData } = useQuery(GET_CATALOG, {
    pollInterval: 2000,
  })

  const selectedSku = selectedProduct?.skus?.find((s: any) => s.size === selectedSize);
  const skuIdForBidsAsks = selectedSku?.id || '';

  const { data: activeBidsData } = useQuery(GET_ACTIVE_BIDS, {
    variables: { skuId: skuIdForBidsAsks },
    skip: !skuIdForBidsAsks,
    pollInterval: 1500,
  })

  const { data: activeAsksData } = useQuery(GET_ACTIVE_ASKS, {
    variables: { skuId: skuIdForBidsAsks },
    skip: !skuIdForBidsAsks,
    pollInterval: 1500,
  })

  const { data: liveStockData } = useQuery(GET_LIVE_STOCK, {
    variables: { skuId: skuIdForBidsAsks },
    skip: !skuIdForBidsAsks,
    pollInterval: 1000,
  })

  useEffect(() => {
    if ((catalogData as any)?.products && (catalogData as any).products.length > 0 && !selectedProduct) {
      setSelectedProduct((catalogData as any).products[0]);
    }
  }, [catalogData, selectedProduct])

  // --- GraphQL Mutations ---
  const [registerUserMut] = useMutation(REGISTER_USER)
  const [createOrderMut] = useMutation(CREATE_ORDER)
  const [receiveItemMut] = useMutation(RECEIVE_ITEM)
  const [submitInspectionMut] = useMutation(SUBMIT_INSPECTION)
  const [placeBidMut] = useMutation(PLACE_BID)
  const [placeAskMut] = useMutation(PLACE_ASK)
  const [createHoldMut] = useMutation(CREATE_HOLD)
  const [releaseHoldMut] = useMutation(RELEASE_HOLD)

  // Dynamic OIDC user info synchronization and registration
  useEffect(() => {
    const info = getUserInfo()
    if (info) {
      setSelectedUser(info.userId)
      setUserName(info.name)
      registerUserMut({
        variables: { id: info.userId, email: info.email, name: info.name }
      }).then(() => {
        addLog('AUTH', `OIDC user profile synchronised: ${info.name}`, 'success')
      }).catch((err) => {
        addLog('AUTH', `OIDC Profile verified: ${err.message}`, 'info')
      })
    }
  }, [registerUserMut])

  const getLowestPrice = (product: any) => {
    if (!product?.skus || product.skus.length === 0) return 0;
    return Math.min(...product.skus.map((s: any) => s.price));
  };
  const getHighestBid = (product: any) => {
    const lowestAsk = getLowestPrice(product);
    return lowestAsk > 5 ? lowestAsk - 5 : lowestAsk;
  };
  const currentPrice = selectedSkuPrice || getLowestPrice(selectedProduct);

  // --- Add Developer System Logs ---
  const addLog = (
    source: LogEntry['source'], 
    message: string, 
    type: LogEntry['type'] = 'info'
  ) => {
    const newLog: LogEntry = {
      id: Math.random().toString(36).substring(7),
      time: new Date().toLocaleTimeString(),
      source,
      message,
      type
    }
    setLogs((prev) => [...prev.slice(-30), newLog])
  }

  // Scroll logs terminal automatically
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [logs])

  // Initialize terminal console
  useEffect(() => {
    addLog('GATEWAY', 'Supergraph loaded. Stitching users, orders, and recommendations adapters.', 'success')
    addLog('TEMPORAL', 'Temporal orchestration cluster active on namespace default.', 'success')
    addLog('KAFKA', 'Topic broker connection initialized on local port 29093.', 'info')
  }, [])

  // Handle User Registration
  const handleRegisterUser = async () => {
    setIsRegistering(true)
    const email = `${selectedUser}@resale-sneakers.com`
    addLog('GATEWAY', `Mutation registerUser triggered: ${selectedUser}`, 'info')
    try {
      await registerUserMut({
        variables: { id: selectedUser, email, name: userName }
      })
      addLog('GATEWAY', `Profile synchronized on database: ${selectedUser}`, 'success')
      alert(`User profile successfully synchronized: ${userName}`)
    } catch (err: any) {
      addLog('GATEWAY', `Registration failed: ${err.message}`, 'error')
    } finally {
      setIsRegistering(false)
    }
  }

  // Place Order (Triggers Temporal Saga)
  const handlePlaceOrder = async () => {
    if (!selectedSize || !skuIdForBidsAsks) {
      alert("Please select your size before checking out.")
      return
    }

    addLog('GATEWAY', `Requesting inventory hold for user ${selectedUser} on SKU ${skuIdForBidsAsks}...`, 'info')
    try {
      const holdRes = await createHoldMut({
        variables: { userId: selectedUser, skuId: skuIdForBidsAsks, durationSec: 60 }
      })
      const result = (holdRes.data as any)?.createHold
      if (!result?.success) {
        addLog('CATALOG-SRV', `Secure hold failed: ${result?.error || 'SOLD_OUT'}`, 'error')
        alert("Hold request failed! This item is temporarily out of stock or held by another buyer.")
        return
      }
      addLog('CATALOG-SRV', `Inventory hold secured until ${result.expiresAt}`, 'success')
      setHoldExpiresAt(result.expiresAt)
      setHoldActive(true)
    } catch (err: any) {
      addLog('GATEWAY', `Secure hold request failed: ${err.message}`, 'error')
      alert("Error securing inventory hold. Please try again.")
      return
    }
    
    addLog('GATEWAY', `Starting createOrder for ${selectedProduct.name} (Size: US ${selectedSize})`, 'info')
    setActiveOrder(null)
    setActiveOrderPrice(currentPrice)
    setCheckoutStep(1) // 1 = Paid (Go activity initiated)
    setCurrentView('checkout')
    
    try {
      const sellerToUse = localStorage.getItem('driplock_stripe_account_id') || 'acct_mock_default_seller'
      const res = await createOrderMut({
        variables: { 
          userId: selectedUser, 
          itemId: `${selectedProduct.name} - US ${selectedSize} (sku: ${skuIdForBidsAsks})`, 
          price: currentPrice,
          sellerId: sellerToUse
        }
      })
      
      const orderId = (res.data as any)?.createOrder?.orderId
      
      addLog('TEMPORAL', `Checkout Saga initialized. WorkflowID: order-wf-${orderId}`, 'info')
      addLog('ORDER-SRV', `Inserting order as PENDING in PostgreSQL.`, 'info')
      
      setActiveOrder(orderId)
      startPolling(800)
    } catch (err: any) {
      addLog('GATEWAY', `Checkout failed: ${err.message}`, 'error')
      setCheckoutStep(0)
      
      // Release hold since order failed
      addLog('GATEWAY', 'Releasing inventory hold due to checkout error.', 'warn')
      try {
        await releaseHoldMut({ variables: { userId: selectedUser, skuId: skuIdForBidsAsks } })
      } catch (e) {}
      setHoldActive(false)
      setHoldExpiresAt(null)
    }
  }

  const handlePlaceBid = async () => {
    if (!selectedSize || !skuIdForBidsAsks) {
      alert("Please select a size first.");
      return;
    }
    const val = parseFloat(bidAmount);
    if (isNaN(val) || val <= 0) {
      alert("Please enter a valid bid amount.");
      return;
    }
    addLog('GATEWAY', `Placing bid offer of $${val} on size US ${selectedSize}`, 'info');
    try {
      await placeBidMut({
        variables: { userId: selectedUser, skuId: skuIdForBidsAsks, price: val }
      });
      addLog('GATEWAY', `Bid successfully placed on order book.`, 'success');
      alert(`Bid of $${val} successfully placed for size ${selectedSize}!`);
      setBidAmount('');
      setShowBidForm(false);
    } catch (err: any) {
      addLog('GATEWAY', `Failed to place bid: ${err.message}`, 'error');
    }
  };

  const handlePlaceAsk = async () => {
    if (!selectedSize || !skuIdForBidsAsks) {
      alert("Please select a size first.");
      return;
    }
    const val = parseFloat(askAmount);
    if (isNaN(val) || val <= 0) {
      alert("Please enter a valid ask amount.");
      return;
    }
    addLog('GATEWAY', `Placing ask listing of $${val} on size US ${selectedSize}`, 'info');
    try {
      await placeAskMut({
        variables: { userId: selectedUser, skuId: skuIdForBidsAsks, price: val }
      });
      addLog('GATEWAY', `Ask successfully listed on order book.`, 'success');
      alert(`Ask of $${val} successfully listed for size ${selectedSize}!`);
      setAskAmount('');
      setShowAskForm(false);
    } catch (err: any) {
      addLog('GATEWAY', `Failed to place ask: ${err.message}`, 'error');
    }
  };

  // Monitor Order State Changes
  const orderStatus = (orderData as any)?.order?.status
  useEffect(() => {
    if (!activeOrder || !orderStatus) return

    addLog('ORDER-SRV', `Order update: ${activeOrder} -> ${orderStatus}`, 'info')

    // Append developer logs depending on the state
    if (orderStatus === 'PAID') {
      setCheckoutStep(1)
      addLog('PAYMENT-SRV', `Payment processed successfully for $${activeOrderPrice}.`, 'success')
      setHoldActive(false)
      setHoldExpiresAt(null)
    } else if (orderStatus === 'AWAITING_SHIPMENT_TO_PLATFORM') {
      setCheckoutStep(1)
      addLog('ORDER-SRV', `Order state set to AWAITING_SHIPMENT_TO_PLATFORM. Waiting for seller dispatch...`, 'info')
    } else if (orderStatus === 'AUTHENTICATING') {
      setCheckoutStep(2)
      addLog('AUTH', `Item received at facility. Starting authentication checks...`, 'info')
    } else if (orderStatus === 'AUTH_PASSED') {
      setCheckoutStep(3)
      addLog('AUTH', `Verification checklist completed: PASSED.`, 'success')
      addLog('PAYMENT-SRV', `Escrow payment released to seller Connect account.`, 'success')
    } else if (orderStatus === 'SHIPPED_TO_BUYER') {
      setCheckoutStep(4)
      addLog('ORDER-SRV', `Item handed over to logistics carrier. Dispatched to buyer.`, 'info')
    } else if (orderStatus === 'COMPLETE') {
      setCheckoutStep(4)
      addLog('ORDER-SRV', `Order completed successfully.`, 'success')
      stopPolling()
    } else if (orderStatus === 'AUTH_FAILED') {
      setCheckoutStep(-1)
      addLog('AUTH', `Verification checklist completed: FAILED.`, 'error')
    } else if (orderStatus === 'REFUNDED') {
      setCheckoutStep(-1)
      addLog('PAYMENT-SRV', `Escrow funds refunded back to buyer.`, 'warn')
      stopPolling()
    } else if (orderStatus === 'FAILED') {
      setCheckoutStep(-1)
      addLog('TEMPORAL', `Workflow failed. Compensation saga concluded.`, 'error')
      stopPolling()
    }
  }, [orderStatus, activeOrder])

  // Get active query list
  const productsList = (catalogData as any)?.products || [];
  const filteredProducts = searchQuery
    ? (recData as any)?.recommendations || []
    : productsList.filter((p: any) => p.id !== 'prod_yeezy_350');

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-[#f4f4f5] font-sans overflow-x-hidden selection:bg-[#bfff00]/25 selection:text-[#bfff00]">
      
      {/* --- Premium Navigation Header --- */}
      <nav className="border-b border-zinc-900 bg-[#0a0a0a]/90 backdrop-blur-md sticky top-0 z-50 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div 
            onClick={() => { setCurrentView('home'); setSelectedSize(null); }}
            className="flex items-center space-x-2.5 cursor-pointer group"
          >
            <div className="w-8 h-8 rounded bg-[#bfff00] text-black flex items-center justify-center font-display text-base font-extrabold select-none shadow-[0_0_15px_rgba(191,255,0,0.2)]">
              D
            </div>
            <span className="font-display text-lg font-black tracking-tighter uppercase group-hover:text-[#bfff00] transition-colors">
              DRIPLOCK
            </span>
          </div>

          <div className="flex items-center space-x-8 text-xs font-mono tracking-widest uppercase">
            <button 
              onClick={() => { setCurrentView('home'); setSelectedSize(null); }}
              className={`hover:text-[#bfff00] transition-colors ${currentView === 'home' ? 'text-[#bfff00]' : 'text-zinc-400'}`}
            >
              Marketplace
            </button>
            <button 
              onClick={() => setCurrentView('seller')}
              className={`hover:text-[#bfff00] transition-colors flex items-center space-x-1.5 ${currentView === 'seller' ? 'text-[#bfff00]' : 'text-zinc-400'}`}
            >
              <span>Seller Portal</span>
              {(!getUserInfo() || (!getUserInfo()?.roles.includes('seller') && !getUserInfo()?.roles.includes('admin'))) && (
                <Lock className="w-3 h-3 text-zinc-600" />
              )}
            </button>
            <button 
              onClick={() => setCurrentView('ops')}
              className={`hover:text-[#bfff00] transition-colors flex items-center space-x-1.5 ${currentView === 'ops' ? 'text-[#bfff00]' : 'text-zinc-400'}`}
            >
              <span>Ops Console</span>
              {(!getUserInfo() || !getUserInfo()?.roles.includes('admin')) && (
                <Lock className="w-3 h-3 text-zinc-600" />
              )}
            </button>
            
            <div className="h-4 w-px bg-zinc-800" />
            
            {getUserInfo() ? (
              <div className="flex items-center space-x-3 text-zinc-300">
                <span className="text-[10px] text-[#bfff00] font-bold">
                  {getUserInfo()?.name} ({getUserInfo()?.roles.includes('seller') ? 'Seller' : getUserInfo()?.roles.includes('admin') ? 'Admin' : 'Buyer'})
                </span>
                <button 
                  onClick={() => {
                    addLog('GATEWAY', 'Initiated OIDC logout redirect sequence', 'info');
                    logout();
                  }}
                  className="text-[9px] border border-zinc-800 hover:border-red-500/50 hover:text-red-400 px-2 py-1 rounded transition-colors cursor-pointer"
                >
                  Logout
                </button>
              </div>
            ) : (
              <button 
                onClick={() => {
                  addLog('GATEWAY', 'Initiated OIDC authorization code login redirect', 'info');
                  login();
                }}
                className="bg-[#bfff00] text-black hover:bg-[#a6d800] px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all shadow-[0_0_10px_rgba(191,255,0,0.15)] cursor-pointer"
              >
                Login
              </button>
            )}

            <div className="h-4 w-px bg-zinc-800" />
            
            <div className="flex items-center space-x-2 text-zinc-400">
              <span className="w-1.5 h-1.5 bg-[#bfff00] rounded-full animate-pulse shadow-[0_0_8px_#bfff00]" />
              <span className="text-[10px]">LIVE NET</span>
            </div>
          </div>
        </div>
      </nav>

      {/* --- Main views switcher --- */}
      <AnimatePresence mode="wait">
        
        {/* HOMEPAGE VIEW */}
        {currentView === 'home' && (
          <motion.div
            key="home"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="max-w-7xl mx-auto px-6 py-8 space-y-16"
          >
            {/* 1. Full-Viewport Hero Drop Cover */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center bg-zinc-950/60 border border-zinc-900 rounded-3xl p-8 lg:p-12 relative overflow-hidden min-h-[550px]">
              
              {/* background design grid */}
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-zinc-900/40 via-transparent to-transparent pointer-events-none" />
              
              {/* Left Hero Texts */}
              <div className="lg:col-span-6 space-y-6 relative z-10">
                <div className="inline-flex items-center space-x-2 bg-[#bfff00]/10 border border-[#bfff00]/30 px-3 py-1 rounded-full text-[10px] font-mono text-[#bfff00]">
                  <Sparkles className="w-3 h-3" />
                  <span>FEATURED DROP LIVE NOW</span>
                </div>

                <h1 className="font-display text-5xl lg:text-7xl font-extrabold uppercase leading-none tracking-tighter text-zinc-50">
                  YEEZY BOOST 350 V2
                </h1>

                {/* monospaced ticker timer */}
                <div className="flex items-center space-x-4 bg-zinc-900/60 border border-zinc-850 p-4 rounded-2xl w-fit">
                  <div className="text-center">
                    <span className="block font-mono text-3xl font-bold text-[#bfff00] tracking-tight">
                      {timeLeft.hrs.toString().padStart(2, '0')}
                    </span>
                    <span className="text-[8px] font-mono uppercase text-zinc-500">HRS</span>
                  </div>
                  <span className="font-mono text-xl text-zinc-650">:</span>
                  <div className="text-center">
                    <span className="block font-mono text-3xl font-bold text-[#bfff00] tracking-tight">
                      {timeLeft.mins.toString().padStart(2, '0')}
                    </span>
                    <span className="text-[8px] font-mono uppercase text-zinc-500">MIN</span>
                  </div>
                  <span className="font-mono text-xl text-zinc-650">:</span>
                  <div className="text-center">
                    <span className="block font-mono text-3xl font-bold text-[#bfff00] tracking-tight">
                      {timeLeft.secs.toString().padStart(2, '0')}
                    </span>
                    <span className="text-[8px] font-mono uppercase text-zinc-500">SEC</span>
                  </div>
                </div>

                <p className="text-sm text-zinc-400 leading-relaxed max-w-md">
                  Kanye West's iconic silhouette in primeknit weave. Retailing at standard price. 
                  Saga-guaranteed transaction fulfillment active.
                </p>

                <div className="flex items-center space-x-4 pt-2">
                  <button 
                    onClick={() => {
                      const hero = (catalogData as any)?.products?.find((p: any) => p.id === 'prod_yeezy_350');
                      if (hero) {
                        setSelectedProduct(hero);
                        setSelectedSize(null);
                        setSelectedSkuPrice(null);
                        setCurrentView('product');
                      }
                    }}
                    className="bg-[#bfff00] hover:bg-[#a6d800] text-black font-display font-extrabold uppercase text-sm px-8 py-4 rounded-xl transition-all shadow-[0_0_25px_rgba(191,255,0,0.15)] flex items-center space-x-2"
                  >
                    <span>ENTER DROP DRAW</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <span className="font-mono text-sm font-bold text-zinc-400">
                    ${(catalogData as any)?.products ? getLowestPrice((catalogData as any).products.find((p: any) => p.id === 'prod_yeezy_350')).toFixed(2) : '220.00'} USD
                  </span>
                </div>
              </div>

              {/* Right Hero Product Shot */}
              <div className="lg:col-span-6 relative z-10 flex justify-center">
                <div className="relative group/hero w-full max-w-[450px] aspect-square rounded-2xl overflow-hidden bg-zinc-900/40">
                  <img 
                    src={(catalogData as any)?.products?.find((p: any) => p.id === 'prod_yeezy_350')?.image || 'https://images.unsplash.com/photo-1584735935682-2f2b69dff9d2?q=80&w=600'} 
                    alt="Yeezy Boost 350 V2"
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover/hero:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                </div>
              </div>

            </div>

            {/* 2. Dense Borderless Drops Grid */}
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-zinc-900 pb-4">
                <h2 className="font-display text-2xl font-black uppercase text-zinc-200">Sneaker Catalog drops</h2>
                
                {/* Search query input */}
                <div className="relative w-64 md:w-80">
                  <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-zinc-500" />
                  <input 
                    type="text"
                    placeholder="Search drops catalog..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-zinc-950/60 border border-zinc-900 pl-9 pr-4 py-2 rounded-xl text-xs focus:outline-none focus:border-[#bfff00] text-zinc-200"
                  />
                </div>
              </div>

              {recLoading ? (
                <div className="flex flex-col items-center justify-center py-16 space-y-2">
                  <RefreshCw className="w-5 h-5 animate-spin text-[#bfff00]" />
                  <span className="text-[10px] font-mono text-zinc-500 uppercase">Embedding Vector search...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-1">
                  {filteredProducts.map((item: any) => (
                    <div 
                      key={item.id}
                      onClick={() => {
                        setSelectedProduct(item);
                        setSelectedSize(null);
                        setSelectedSkuPrice(null);
                        setCurrentView('product');
                      }}
                      className="group relative aspect-square bg-zinc-950 overflow-hidden cursor-pointer"
                    >
                      {/* Product full-bleed image */}
                      <img 
                        src={item.image} 
                        alt={item.name}
                        className="w-full h-full object-cover grayscale brightness-90 group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700"
                      />
                      
                      {/* Overlay mask */}
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-6" />
                      
                      {/* Text info positioned on hover directly over the image */}
                      <div className="absolute bottom-6 left-6 right-6 flex items-end justify-between translate-y-4 group-hover:translate-y-0 opacity-0 group-hover:opacity-100 transition-all duration-300">
                        <div className="space-y-1">
                          <span className="text-[10px] font-mono text-[#bfff00] uppercase block">Resale drop</span>
                          <h3 className="font-display text-sm font-black uppercase text-white leading-tight">{item.name}</h3>
                          <p className="text-[10px] text-zinc-400 line-clamp-1 max-w-[200px]">{item.desc}</p>
                        </div>
                        <span className="font-mono text-xs font-bold text-white bg-black/75 px-3 py-1.5 rounded-lg border border-zinc-800">
                          ${getLowestPrice(item).toFixed(2)}
                        </span>
                      </div>

                      {/* Display Score if Vector Result */}
                      {searchQuery && (
                        <div className="absolute top-4 left-4 bg-black/85 border border-[#bfff00]/30 rounded-lg px-2.5 py-1 text-[9px] font-mono text-[#bfff00]">
                          Cosine Match: {(item as any).score ? (item as any).score.toFixed(4) : '1.000'}
                        </div>
                      )}

                    </div>
                  ))}
                </div>
              )}
            </div>

          </motion.div>
        )}

        {/* PRODUCT DETAILS VIEW */}
        {currentView === 'product' && selectedProduct && (
          <motion.div
            key="product"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="max-w-7xl mx-auto px-6 py-12"
          >
            {/* Back button link */}
            <button 
              onClick={() => { setCurrentView('home'); setSelectedSize(null); }}
              className="inline-flex items-center space-x-2 text-xs font-mono uppercase text-zinc-400 hover:text-[#bfff00] mb-8"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Drops</span>
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
              
              {/* Product Big Shot (Left) */}
              <div className="lg:col-span-7 bg-zinc-950/45 border border-zinc-900 rounded-3xl p-6 overflow-hidden flex items-center justify-center relative">
                <img 
                  src={selectedProduct.image} 
                  alt={selectedProduct.name}
                  className="w-full h-auto object-contain rounded-2xl max-h-[500px]"
                />
                
                {/* Verified authentic persistent stamp badge */}
                <div className="absolute bottom-6 left-6 inline-flex items-center space-x-2 bg-black/80 border border-[#bfff00]/30 px-3.5 py-2 rounded-xl backdrop-blur-sm">
                  <CheckCircle2 className="w-4 h-4 text-[#bfff00]" />
                  <span className="text-[10px] font-mono text-zinc-150 uppercase tracking-widest">
                    Verified Authentic Hype
                  </span>
                </div>
              </div>

              {/* Buying Options (Right) */}
              <div className="lg:col-span-5 space-y-8 flex flex-col justify-between">
                <div className="space-y-6">
                  <div>
                    <span className="text-xs font-mono text-zinc-500 uppercase tracking-widest">RESALE MARKET</span>
                    <h1 className="font-display text-4xl font-black uppercase text-zinc-100 tracking-tight leading-tight mt-1">
                      {selectedProduct.name}
                    </h1>
                    <p className="text-sm text-zinc-400 mt-2">{selectedProduct.desc}</p>
                  </div>

                  {/* Bid/Ask matching values */}
                  <div className="grid grid-cols-2 gap-4 bg-zinc-950/60 border border-zinc-900 p-4 rounded-2xl">
                    <div>
                      <span className="block text-[9px] font-mono uppercase text-zinc-500 mb-1">Lowest Ask</span>
                      <p className="font-mono text-xl font-bold text-white">${getLowestPrice(selectedProduct).toFixed(2)}</p>
                    </div>
                    <div className="border-l border-zinc-850 pl-4">
                      <span className="block text-[9px] font-mono uppercase text-zinc-500 mb-1">Highest Bid</span>
                      <p className="font-mono text-xl font-bold text-zinc-400">${getHighestBid(selectedProduct).toFixed(2)}</p>
                    </div>
                  </div>

                  {/* Size scarcity grids */}
                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-xs font-mono text-zinc-400">
                      <span>SELECT SIZE (US MEN)</span>
                      <span className="text-[#bfff00] text-[10px]">DYNAMIC INVENTORY</span>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {(selectedProduct.skus && selectedProduct.skus.length > 0
                        ? selectedProduct.skus
                        : ['8', '9', '9.5', '10', '10.5', '11', '12', '13'].map(size => ({
                            id: `sku_fallback_${size}`,
                            size,
                            price: getLowestPrice(selectedProduct),
                            inventoryCount: size === '10' || size === '13' ? 1 : 5
                          }))
                      ).map((sku: any) => {
                        const isSelected = selectedSize === sku.size;
                        const liveStockCount = (isSelected && (liveStockData as any)?.liveStock !== undefined)
                          ? (liveStockData as any).liveStock
                          : sku.inventoryCount;
                        const isScarce = liveStockCount <= 1;
                        return (
                          <button
                            key={sku.id}
                            onClick={() => {
                              setSelectedSize(sku.size);
                              setSelectedSkuPrice(sku.price);
                            }}
                            className={`p-3 rounded-xl border flex flex-col items-center justify-center transition-all ${
                              isSelected 
                                ? 'bg-[#bfff00] border-[#bfff00] text-black shadow-[0_0_15px_rgba(191,255,0,0.15)]'
                                : 'bg-zinc-950/80 border-zinc-900 text-zinc-300 hover:border-zinc-700'
                            }`}
                          >
                            <span className="text-xs font-mono font-bold">US {sku.size}</span>
                            <span className={`text-[8px] font-mono uppercase ${
                              isSelected ? 'text-black/60' : isScarce ? 'text-[#bfff00]' : 'text-zinc-650'
                            }`}>
                              {isScarce ? `Only ${liveStockCount} left` : 'In Stock'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                </div>
            </div>

                {/* Action panel */}
                <div className="space-y-4 pt-4 border-t border-zinc-900">
                  {selectedSize && (
                    <div className="bg-zinc-950/80 border border-zinc-900 p-4 rounded-2xl space-y-2 text-xs font-mono">
                      <div className="flex justify-between text-zinc-500 uppercase text-[9px] tracking-wider pb-1.5 border-b border-zinc-900">
                        <span>Size US {selectedSize} Market Spreads</span>
                        <span className="text-[#bfff00]">Live Book</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-zinc-400">Highest Active Bid:</span>
                        <span className="text-emerald-450 font-bold">
                          {(activeBidsData as any)?.activeBids && (activeBidsData as any).activeBids.length > 0
                            ? `$${(activeBidsData as any).activeBids[0].price.toFixed(2)}`
                            : 'No bids'}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-zinc-400">Lowest Active Ask:</span>
                        <span className="text-white font-bold">
                          {(activeAsksData as any)?.activeAsks && (activeAsksData as any).activeAsks.length > 0
                            ? `$${(activeAsksData as any).activeAsks[0].price.toFixed(2)}`
                            : 'No asks'}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs font-mono text-zinc-500">
                    <span>Ask Price</span>
                    <span className="text-white font-bold">${currentPrice.toFixed(2)} USD</span>
                  </div>

                  <button
                    onClick={handlePlaceOrder}
                    className="w-full bg-[#bfff00] hover:bg-[#a6d800] text-black font-display font-extrabold uppercase text-sm py-4 rounded-xl transition-all shadow-[0_0_20px_rgba(191,255,0,0.1)] flex items-center justify-center space-x-2"
                  >
                    <span>BUY NOW</span>
                    <ShoppingBag className="w-4 h-4" />
                  </button>

                  {showBidForm && (
                    <div className="bg-zinc-950 border border-[#bfff00]/30 p-4 rounded-2xl space-y-3 shadow-[0_0_15px_rgba(191,255,0,0.05)]">
                      <span className="block text-[10px] font-mono uppercase text-[#bfff00] tracking-wider">Place Buying Bid</span>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          placeholder="Bid Price (USD)"
                          value={bidAmount}
                          onChange={(e) => setBidAmount(e.target.value)}
                          className="flex-1 bg-zinc-900 border border-zinc-850 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#bfff55]"
                        />
                        <button
                          onClick={handlePlaceBid}
                          className="bg-[#bfff00] hover:bg-[#a6d800] text-black font-mono font-bold text-xs px-4 py-2 rounded-xl transition-all"
                        >
                          Submit
                        </button>
                        <button
                          onClick={() => { setShowBidForm(false); setBidAmount(''); }}
                          className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-400 font-mono text-xs px-3 py-2 rounded-xl transition-all"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {showAskForm && (
                    <div className="bg-zinc-950 border border-zinc-800 p-4 rounded-2xl space-y-3">
                      <span className="block text-[10px] font-mono uppercase text-zinc-300 tracking-wider">Place Selling Ask</span>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          placeholder="Ask Price (USD)"
                          value={askAmount}
                          onChange={(e) => setAskAmount(e.target.value)}
                          className="flex-1 bg-zinc-900 border border-zinc-850 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-zinc-755"
                        />
                        <button
                          onClick={handlePlaceAsk}
                          className="bg-white hover:bg-zinc-200 text-black font-mono font-bold text-xs px-4 py-2 rounded-xl transition-all"
                        >
                          Submit
                        </button>
                        <button
                          onClick={() => { setShowAskForm(false); setAskAmount(''); }}
                          className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-400 font-mono text-xs px-3 py-2 rounded-xl transition-all"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {!showBidForm && !showAskForm && (
                    <div className="flex items-center justify-between gap-3">
                      <button
                        onClick={() => {
                          if (!selectedSize) { alert("Please select a size first."); return; }
                          setShowBidForm(true);
                        }}
                        className="flex-1 bg-zinc-950 border border-zinc-900 hover:border-zinc-800 text-zinc-300 py-3 rounded-xl text-xs font-mono uppercase tracking-widest transition-all"
                      >
                        PLACE BID
                      </button>
                      <button
                        onClick={() => {
                          if (!selectedSize) { alert("Please select a size first."); return; }
                          setShowAskForm(true);
                        }}
                        className="flex-1 bg-zinc-950 border border-zinc-900 hover:border-[#bfff00] text-[#bfff00] py-3 rounded-xl text-xs font-mono uppercase tracking-widest transition-all"
                      >
                        SELL / ASK
                      </button>
                      <button className="p-3 bg-zinc-950 border border-zinc-900 rounded-xl hover:text-red-400 transition-colors">
                        <Heart className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

              </div>

            </div>
          </motion.div>
        )}

        {/* CHECKOUT TRACKER VIEW */}
        {currentView === 'checkout' && (
          <motion.div
            key="checkout"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="max-w-4xl mx-auto px-6 py-12 space-y-12"
          >
            {/* Nav check */}
            <div className="flex items-center justify-between border-b border-zinc-900 pb-5">
              <div className="space-y-1">
                <span className="text-xs font-mono text-zinc-500 uppercase">SAGA ORCHESTRATION PIPELINE</span>
                <h1 className="font-display text-2xl font-black uppercase text-zinc-200">
                  Transaction Audit Timeline
                </h1>
              </div>

              <button
                onClick={() => { setCurrentView('home'); setSelectedSize(null); }}
                className="text-xs font-mono uppercase bg-zinc-900 hover:bg-zinc-850 text-zinc-300 px-4 py-2 rounded-xl transition-all"
              >
                Exit Tracker
              </button>
            </div>

            {holdActive && holdTimeLeft > 0 && (
              <div className="bg-[#bfff00]/10 border border-[#bfff00]/30 rounded-2xl p-4 flex items-center justify-between text-xs font-mono text-zinc-300">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#bfff00] animate-pulse" />
                  <span>SECURE INVENTORY RESERVATION HELD FOR YOU</span>
                </div>
                <div className="text-[#bfff00] font-black">
                  {holdTimeLeft} SECONDS REMAINING
                </div>
              </div>
            )}

            {/* Stepper tracking container */}
            <div className="bg-zinc-950/60 border border-zinc-900 rounded-3xl p-8 relative overflow-hidden">
              
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
                
                {/* Stepper info details */}
                <div className="md:col-span-8 space-y-8 relative pl-6 border-l border-zinc-900">
                  
                  {/* Step 1: Paid status */}
                  <div className="relative">
                    <div className={`absolute -left-[37px] top-0 p-1.5 rounded-full border ${
                      checkoutStep >= 1 ? 'bg-zinc-950 border-[#bfff00] text-[#bfff00] shadow-[0_0_10px_#bfff00]' : 'bg-zinc-900 border-zinc-800 text-zinc-650'
                    }`}>
                      <Check className="w-3.5 h-3.5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-200">1. Order Paid</h3>
                      <p className="text-xs text-zinc-400">Order successfully created and processed by Go payment engine.</p>
                      {activeOrder && (
                        <span className="text-[10px] font-mono text-zinc-600 block">ID: {activeOrder}</span>
                      )}
                    </div>
                  </div>

                  {/* Step 2: Arrived at authentication center */}
                  <div className="relative">
                    <div className={`absolute -left-[37px] top-0 p-1.5 rounded-full border ${
                      checkoutStep >= 2 ? 'bg-zinc-950 border-[#bfff00] text-[#bfff00] shadow-[0_0_10px_#bfff00]' : 'bg-zinc-900 border-zinc-800 text-zinc-650'
                    }`}>
                      <Database className="w-3.5 h-3.5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-200">2. Shipped to Us</h3>
                      <p className="text-xs text-zinc-400">Seller dispatched product. Arrived at Driplock facility.</p>
                    </div>
                  </div>

                  {/* Step 3: Audit inspection */}
                  <div className="relative">
                    <div className={`absolute -left-[37px] top-0 p-1.5 rounded-full border ${
                      checkoutStep >= 3 ? 'bg-zinc-950 border-[#bfff00] text-[#bfff00] shadow-[0_0_10px_#bfff00]' : 'bg-zinc-900 border-zinc-800 text-zinc-650'
                    }`}>
                      <Layers className="w-3.5 h-3.5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-200">3. Authenticating</h3>
                      <p className="text-xs text-zinc-400">Product details, RFID chips, and stitch alignment inspected by auditors.</p>
                    </div>
                  </div>

                  {/* Step 4: Dispatched to buyer */}
                  <div className="relative">
                    <div className={`absolute -left-[37px] top-0 p-1.5 rounded-full border ${
                      checkoutStep >= 4 ? 'bg-zinc-950 border-[#bfff00] text-[#bfff00] shadow-[0_0_10px_#bfff00]' : 'bg-zinc-900 border-zinc-800 text-zinc-650'
                    }`}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-200">4. Shipped to You</h3>
                      <p className="text-xs text-zinc-400">Item verified authentic. Package dispatched with premium tracker.</p>
                    </div>
                  </div>

                </div>

                {/* Stepper graphic card info */}
                <div className="md:col-span-4 space-y-4">
                  <div className="bg-zinc-950 border border-zinc-900 p-5 rounded-2xl space-y-4">
                    <span className="text-[9px] font-mono uppercase text-zinc-500 block">Item Summary</span>
                    <div className="aspect-video rounded-xl bg-zinc-900 overflow-hidden relative">
                      <img 
                        src={selectedProduct.image} 
                        alt={selectedProduct.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <h4 className="font-display text-xs font-black uppercase text-white truncate">{selectedProduct.name}</h4>
                      <span className="text-[10px] font-mono text-zinc-500">Size: US Men {selectedSize || 'N/A'}</span>
                    </div>
                    <div className="border-t border-zinc-900 pt-3 flex justify-between items-center text-xs font-mono">
                      <span className="text-zinc-500">Price Paid</span>
                      <span className="text-[#bfff00] font-bold">${activeOrderPrice.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Dev/Sim controls */}
                  {orderStatus === 'AWAITING_SHIPMENT_TO_PLATFORM' && (
                    <div className="bg-zinc-950 border border-[#bfff00]/35 p-5 rounded-3xl space-y-3.5 shadow-[0_0_25px_rgba(191,255,0,0.08)]">
                      <div className="flex items-center space-x-2">
                        <span className="w-1.5 h-1.5 bg-[#bfff00] rounded-full animate-ping" />
                        <h4 className="text-[10px] font-mono uppercase text-[#bfff00] tracking-wider">Ops Simulation Control</h4>
                      </div>
                      <p className="text-[10px] text-zinc-400 leading-relaxed font-mono">
                        Funds escrowed. Simulate scanning the package receipt at the physical facility.
                      </p>
                      <button
                        onClick={async () => {
                          addLog('GATEWAY', `Mutation receiveItem triggered for ${activeOrder}`, 'info')
                          try {
                            await receiveItemMut({ variables: { orderId: activeOrder } })
                            addLog('GATEWAY', `ShipToPlatformSignal sent to Temporal workflow. Status updated to AUTHENTICATING.`, 'success')
                          } catch (err: any) {
                            addLog('GATEWAY', `Failed to send signal: ${err.message}`, 'error')
                          }
                        }}
                        className="w-full bg-[#bfff00] hover:bg-[#a6d800] text-black font-display font-extrabold uppercase text-[10px] py-3 rounded-xl transition-all shadow-[0_0_15px_rgba(191,255,0,0.15)]"
                      >
                        Simulate Hub Receipt (Scan Item)
                      </button>
                    </div>
                  )}

                  {orderStatus === 'AUTHENTICATING' && (
                    <div className="bg-zinc-950 border border-amber-500/20 p-5 rounded-3xl space-y-3.5 shadow-[0_0_25px_rgba(245,158,11,0.03)]">
                      <div className="flex items-center space-x-2">
                        <span className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-ping" />
                        <h4 className="text-[10px] font-mono uppercase text-amber-405 tracking-wider">Verification Active</h4>
                      </div>
                      <p className="text-[10px] text-zinc-400 leading-relaxed font-mono">
                        Item received at hub. Please go to the <strong>Ops Console</strong> in the navbar to perform the physical authentication audit.
                      </p>
                      <button
                        onClick={() => setCurrentView('ops')}
                        className="w-full bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-200 font-display font-extrabold uppercase text-[10px] py-3 rounded-xl transition-all"
                      >
                        Open Ops Console
                      </button>
                    </div>
                  )}
                </div>

              </div>

            </div>

            {/* Developer logs console debug */}
            <div className="bg-zinc-950 border border-zinc-900 rounded-3xl overflow-hidden flex flex-col h-[320px]">
              <div className="bg-zinc-900 border-b border-zinc-950 px-4 py-3 flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Terminal className="w-4 h-4 text-[#bfff00]" />
                  <span className="text-xs font-mono text-zinc-400">gRPC & Temporal Dev Console</span>
                </div>
                <button 
                  onClick={() => setLogs([])}
                  className="text-[10px] font-mono text-zinc-500 hover:text-zinc-300"
                >
                  Clear
                </button>
              </div>

              <div className="flex-1 p-4 font-mono text-xs overflow-y-auto space-y-2.5 max-h-[250px] text-zinc-300 bg-[#020202]">
                <AnimatePresence initial={false}>
                  {logs.length === 0 ? (
                    <span className="text-zinc-650 text-[10px]">Awaiting system events...</span>
                  ) : (
                    logs.map((log) => (
                      <motion.div
                        key={log.id}
                        initial={{ opacity: 0, x: -5 }}
                        animate={{ opacity: 1, x: 0 }}
                        className="flex items-start space-x-2"
                      >
                        <span className="text-zinc-600 shrink-0 text-[10px]">{log.time}</span>
                        <span className={`text-[10px] font-bold shrink-0 w-[80px] uppercase ${
                          log.source === 'GATEWAY' ? 'text-purple-400' :
                          log.source === 'ORDER-SRV' ? 'text-blue-400' :
                          log.source === 'PAYMENT-SRV' ? 'text-emerald-400' :
                          log.source === 'TEMPORAL' ? 'text-amber-400' : 'text-pink-400'
                        }`}>
                          [{log.source}]
                        </span>
                        <span className={`text-[11px] leading-relaxed break-all ${
                          log.type === 'success' ? 'text-emerald-400' :
                          log.type === 'warn' ? 'text-amber-400' :
                          log.type === 'error' ? 'text-red-400' : 'text-zinc-300'
                        }`}>
                          {log.message}
                        </span>
                      </motion.div>
                    ))
                  )}
                </AnimatePresence>
                <div ref={terminalEndRef} />
              </div>
            </div>

          </motion.div>
        )}

        {/* SELLER DASHBOARD VIEW */}
        {currentView === 'seller' && (!getUserInfo() ? (
          <motion.div
            key="seller-lock"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="max-w-xl mx-auto my-20 p-8 bg-zinc-950/80 border border-zinc-850 rounded-3xl text-center space-y-6 shadow-2xl backdrop-blur-xl"
          >
            <div className="w-16 h-16 mx-auto bg-zinc-900 border border-zinc-800 rounded-2xl flex items-center justify-center text-[#bfff00]">
              <Lock className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span className="text-xs font-mono text-zinc-500 uppercase tracking-widest block">Authentication Required</span>
              <h2 className="font-display text-2xl font-black uppercase text-zinc-100">Seller Portal Locked</h2>
              <p className="text-xs text-zinc-400 leading-relaxed max-w-md mx-auto">
                Access to seller inventory listing management and Stripe Connect payout destinations requires an authenticated identity.
              </p>
            </div>
            <button 
              onClick={() => {
                addLog('GATEWAY', 'Initiated OIDC login from Seller Portal barrier', 'info')
                login()
              }}
              className="w-full bg-[#bfff00] hover:bg-[#a6d800] text-black font-display font-extrabold uppercase text-xs py-4 rounded-xl transition-all shadow-[0_0_20px_rgba(191,255,0,0.15)] cursor-pointer"
            >
              Sign In with Keycloak OIDC
            </button>
          </motion.div>
        ) : (!getUserInfo()?.roles.includes('seller') && !getUserInfo()?.roles.includes('admin')) ? (
          <motion.div
            key="seller-restricted"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="max-w-xl mx-auto my-20 p-8 bg-zinc-950/80 border border-rose-900/40 rounded-3xl text-center space-y-6 shadow-2xl backdrop-blur-xl"
          >
            <div className="w-16 h-16 mx-auto bg-rose-950/40 border border-rose-900/50 rounded-2xl flex items-center justify-center text-rose-400">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span className="text-xs font-mono text-rose-400 uppercase tracking-widest block">Role Restriction</span>
              <h2 className="font-display text-2xl font-black uppercase text-zinc-100">Seller Clearance Required</h2>
              <p className="text-xs text-zinc-400 leading-relaxed max-w-md mx-auto">
                Authenticated as <strong className="text-zinc-200">{getUserInfo()?.name}</strong>. Your account currently holds the roles <code className="text-[#bfff00]">{getUserInfo()?.roles.join(', ') || 'buyer'}</code>, but <code className="text-[#bfff00]">seller</code> or <code className="text-[#bfff00]">admin</code> role privileges are required.
              </p>
            </div>
            <button 
              onClick={() => logout()}
              className="w-full bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 font-display font-bold uppercase text-xs py-3.5 rounded-xl transition-all cursor-pointer"
            >
              Switch Account / Re-authenticate
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="seller"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="max-w-7xl mx-auto px-6 py-12 space-y-12"
          >
            {/* Top seller info bar */}
            <div className="flex items-center justify-between border-b border-zinc-900 pb-5">
              <div className="space-y-1">
                <span className="text-xs font-mono text-zinc-500 uppercase">SELLER DATA PORTAL</span>
                <h1 className="font-display text-2xl font-black uppercase text-zinc-200">
                  Seller Console Inventory
                </h1>
              </div>

              <div className="flex items-center space-x-4">
                <div className="bg-zinc-950 border border-zinc-900 rounded-xl px-4 py-2 text-right">
                  <span className="block text-[9px] font-mono uppercase text-zinc-500">Total Payouts</span>
                  <span className="font-mono text-sm font-bold text-[#bfff00]">$1,450.00 USD</span>
                </div>
              </div>
            </div>

            {/* Sync User Profiles / Seller registration */}
            <div className="bg-zinc-950/60 border border-zinc-900 rounded-3xl p-6 grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
              <div>
                <label className="block text-[10px] font-mono uppercase text-zinc-500 mb-1.5">User profile sync</label>
                <select 
                  value={selectedUser}
                  onChange={(e) => setSelectedUser(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-850 rounded-xl px-3 py-2.5 text-xs text-zinc-300 focus:outline-none focus:border-[#bfff00]"
                >
                  {getUserInfo() ? (
                    <option value={getUserInfo()?.userId}>{getUserInfo()?.name} (OIDC Authenticated)</option>
                  ) : (
                    <>
                      <option value="user_graphql">user_graphql (E2E profile)</option>
                      <option value="user_john">user_john (Temporal test)</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-zinc-500 mb-1.5">Seller Display Name</label>
                <input 
                  type="text" 
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-850 rounded-xl px-3 py-2.5 text-xs text-zinc-300 focus:outline-none focus:border-[#bfff00]"
                />
              </div>

              <button
                onClick={handleRegisterUser}
                disabled={isRegistering}
                className="bg-[#bfff00] hover:bg-[#a6d800] text-black font-display font-extrabold uppercase text-xs py-3.5 px-4 rounded-xl transition-all shadow-[0_0_15px_rgba(191,255,0,0.1)] flex items-center justify-center space-x-2"
              >
                {isRegistering ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <span>Sync Profile Adapter</span>
                )}
              </button>
            </div>

            {/* Stripe Connect Onboarding Panel */}
            <div className="bg-zinc-950/60 border border-zinc-900 rounded-3xl p-6 flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="flex items-center space-x-4">
                <div className="bg-indigo-950/60 border border-indigo-900 rounded-2xl p-3 text-indigo-400">
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block">Stripe Connect Integration</span>
                  <h3 className="font-display font-black text-lg text-zinc-200 uppercase">Seller Payout Destination</h3>
                  <p className="text-xs text-zinc-400 max-w-xl">
                    Connect your Stripe account to receive direct deposits when sold items successfully pass physical validation. Funds are held securely in platform escrow.
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-4 w-full md:w-auto font-mono">
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-3 text-left w-full md:w-48 font-mono">
                  <span className="block text-[8px] uppercase text-zinc-500">Stripe Account ID</span>
                  <span className="block text-xs font-bold text-zinc-300 mt-1 truncate">
                    {stripeAccountId ? stripeAccountId : 'Not Connected'}
                  </span>
                  <span className={`inline-block px-1.5 py-0.5 rounded text-[8px] font-bold mt-1.5 ${stripeAccountId ? 'bg-emerald-950 text-emerald-400 border border-emerald-900' : 'bg-rose-950 text-rose-400 border border-rose-900'}`}>
                    {stripeAccountId ? 'ACTIVE PAYOUTS' : 'RESTRICTED'}
                  </span>
                </div>

                {!stripeAccountId ? (
                  <button
                    onClick={handleStripeOnboard}
                    className="bg-[#635bff] hover:bg-[#5b52eb] text-white font-display font-extrabold uppercase text-xs py-4 px-6 rounded-2xl transition-all shadow-[0_0_15px_rgba(99,91,255,0.15)] flex items-center justify-center space-x-2 shrink-0"
                  >
                    <span>Connect Stripe</span>
                  </button>
                ) : (
                  <button
                    onClick={handleStripeDisconnect}
                    className="bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 text-zinc-400 hover:text-zinc-200 font-display font-extrabold uppercase text-xs py-4 px-6 rounded-2xl transition-all shrink-0"
                  >
                    <span>Disconnect</span>
                  </button>
                )}
              </div>
            </div>

            {/* Dense table interface listing listings */}
            <div className="bg-zinc-950 border border-zinc-900 rounded-3xl overflow-hidden shadow-2xl">
              <div className="p-5 border-b border-zinc-900 flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-wider text-zinc-300">ACTIVE LISTINGS & OFFERS</span>
                <span className="text-[10px] font-mono text-zinc-500">5 Items Listed</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs border-collapse">
                  <thead>
                    <tr className="bg-zinc-900/40 text-zinc-500 border-b border-zinc-900">
                      <th className="p-4 font-normal uppercase text-[10px]">Product details</th>
                      <th className="p-4 font-normal uppercase text-[10px]">Size men</th>
                      <th className="p-4 font-normal uppercase text-[10px]">Status</th>
                      <th className="p-4 font-normal uppercase text-[10px] text-right">Lowest Ask</th>
                      <th className="p-4 font-normal uppercase text-[10px] text-right">Highest Bid</th>
                      <th className="p-4 font-normal uppercase text-[10px] text-right">Payout Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900 text-zinc-300">
                    <tr>
                      <td className="p-4 font-bold text-white uppercase">Adidas Yeezy Boost 350 V2</td>
                      <td className="p-4">US 10</td>
                      <td className="p-4">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-900 text-[10px]">
                          ACTIVE
                        </span>
                      </td>
                      <td className="p-4 text-right font-bold text-white">$220.00</td>
                      <td className="p-4 text-right text-zinc-400">$215.00</td>
                      <td className="p-4 text-right text-[#bfff00] font-bold">$209.00</td>
                    </tr>
                    <tr>
                      <td className="p-4 font-bold text-white uppercase">Nike Air Jordan 1 Retro High</td>
                      <td className="p-4">US 9.5</td>
                      <td className="p-4">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-900 text-[10px]">
                          ACTIVE
                        </span>
                      </td>
                      <td className="p-4 text-right font-bold text-white">$180.00</td>
                      <td className="p-4 text-right text-zinc-400">$172.00</td>
                      <td className="p-4 text-right text-[#bfff00] font-bold">$167.00</td>
                    </tr>
                    <tr>
                      <td className="p-4 font-bold text-white uppercase">Jordan 4 Retro Military Blue</td>
                      <td className="p-4">US 11</td>
                      <td className="p-4">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-amber-950 text-amber-400 border border-amber-900 text-[10px]">
                          SOLD - VERIFYING
                        </span>
                      </td>
                      <td className="p-4 text-right font-bold text-white">$210.00</td>
                      <td className="p-4 text-right text-zinc-400">$205.00</td>
                      <td className="p-4 text-right text-emerald-400 font-bold">$199.50</td>
                    </tr>
                    <tr>
                      <td className="p-4 font-bold text-white uppercase">Supreme Box Logo Hoodie Black</td>
                      <td className="p-4">US L</td>
                      <td className="p-4">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-500 border border-zinc-800 text-[10px]">
                          PENDING PAYMENT
                        </span>
                      </td>
                      <td className="p-4 text-right font-bold text-white">$160.00</td>
                      <td className="p-4 text-right text-zinc-400">$150.00</td>
                      <td className="p-4 text-right text-zinc-500 font-bold">$148.00</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Sales performance trend tracker chart */}
            <div className="bg-zinc-950 border border-zinc-900 rounded-3xl p-6 grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-4">
                <h3 className="text-xs font-mono uppercase text-zinc-300 flex items-center space-x-2">
                  <TrendingUp className="w-4 h-4 text-[#bfff00]" />
                  <span>Market Payout Performance</span>
                </h3>
                <p className="text-xs text-zinc-400">
                  Seller metrics are scaled to standard payout grids. Payouts are captured after Temporal Saga confirmations and CDC event streams conclude.
                </p>
              </div>

              <div className="flex items-center justify-around border-l border-zinc-900 pl-8">
                <div className="text-center">
                  <span className="block text-[10px] font-mono text-zinc-500 uppercase">Avg Shipping Time</span>
                  <span className="font-mono text-xl font-bold text-white">1.8 Days</span>
                </div>
                <div className="text-center">
                  <span className="block text-[10px] font-mono text-zinc-500 uppercase">Success Rate</span>
                  <span className="font-mono text-xl font-bold text-[#bfff00]">99.8%</span>
                </div>
              </div>
            </div>

          </motion.div>
        ))}

        {/* OPS CONSOLE VIEW */}
        {currentView === 'ops' && (!getUserInfo() ? (
          <motion.div
            key="ops-lock"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="max-w-xl mx-auto my-20 p-8 bg-zinc-950/80 border border-zinc-850 rounded-3xl text-center space-y-6 shadow-2xl backdrop-blur-xl"
          >
            <div className="w-16 h-16 mx-auto bg-zinc-900 border border-zinc-800 rounded-2xl flex items-center justify-center text-[#bfff00]">
              <Lock className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span className="text-xs font-mono text-zinc-500 uppercase tracking-widest block">Authentication Required</span>
              <h2 className="font-display text-2xl font-black uppercase text-zinc-100">Facility Ops Desk Locked</h2>
              <p className="text-xs text-zinc-400 leading-relaxed max-w-md mx-auto">
                Physical authentication verification queue and hub inspection tools are strictly restricted to verified platform administrators.
              </p>
            </div>
            <button 
              onClick={() => {
                addLog('GATEWAY', 'Initiated OIDC login from Ops Desk barrier', 'info')
                login()
              }}
              className="w-full bg-[#bfff00] hover:bg-[#a6d800] text-black font-display font-extrabold uppercase text-xs py-4 rounded-xl transition-all shadow-[0_0_20px_rgba(191,255,0,0.15)] cursor-pointer"
            >
              Sign In with Keycloak OIDC
            </button>
          </motion.div>
        ) : (!getUserInfo()?.roles.includes('admin')) ? (
          <motion.div
            key="ops-restricted"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="max-w-xl mx-auto my-20 p-8 bg-zinc-950/80 border border-rose-900/40 rounded-3xl text-center space-y-6 shadow-2xl backdrop-blur-xl"
          >
            <div className="w-16 h-16 mx-auto bg-rose-950/40 border border-rose-900/50 rounded-2xl flex items-center justify-center text-rose-400">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span className="text-xs font-mono text-rose-400 uppercase tracking-widest block">Security Restriction</span>
              <h2 className="font-display text-2xl font-black uppercase text-zinc-100">Admin Clearance Required</h2>
              <p className="text-xs text-zinc-400 leading-relaxed max-w-md mx-auto">
                Authenticated as <strong className="text-zinc-200">{getUserInfo()?.name}</strong>. Physical verification approval requires an assigned <code className="text-[#bfff00]">admin</code> role.
              </p>
            </div>
            <button 
              onClick={() => logout()}
              className="w-full bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 font-display font-bold uppercase text-xs py-3.5 rounded-xl transition-all cursor-pointer"
            >
              Switch Account / Re-authenticate
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="ops"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="max-w-7xl mx-auto px-6 py-12 space-y-12"
          >
            <div className="flex items-center justify-between border-b border-zinc-900 pb-5">
              <div className="space-y-1">
                <span className="text-xs font-mono text-zinc-500 uppercase">Driplock Physical Verification Desk</span>
                <h1 className="font-display text-2xl font-black uppercase text-zinc-200">
                  Facility Ops Console
                </h1>
              </div>
              <div className="text-xs font-mono text-zinc-400">
                Pending Audits: {(inspectionsData as any)?.inspections?.filter((i: any) => i.status === 'PENDING').length || 0}
              </div>
            </div>

            {/* Inspections List */}
            <div className="bg-zinc-950 border border-zinc-900 rounded-3xl overflow-hidden shadow-2xl">
              <div className="p-5 border-b border-zinc-900">
                <span className="text-xs font-mono uppercase tracking-wider text-zinc-300">Physical Verification Queue</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs border-collapse">
                  <thead>
                    <tr className="bg-zinc-900/40 text-zinc-500 border-b border-zinc-900">
                      <th className="p-4 font-normal uppercase text-[10px]">Inspection ID</th>
                      <th className="p-4 font-normal uppercase text-[10px]">Order ID</th>
                      <th className="p-4 font-normal uppercase text-[10px]">Item Details</th>
                      <th className="p-4 font-normal uppercase text-[10px]">Status</th>
                      <th className="p-4 font-normal uppercase text-[10px] text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900 text-zinc-300">
                    {!(inspectionsData as any)?.inspections || (inspectionsData as any).inspections.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-zinc-500">
                          No inspections in the verification pipeline yet. Place an order and simulate receipt to start!
                        </td>
                      </tr>
                    ) : (
                      (inspectionsData as any).inspections.map((ins: any) => {
                        const isPending = ins.status === 'PENDING';
                        return (
                          <tr key={ins.id} className="hover:bg-zinc-900/20">
                            <td className="p-4 font-bold text-white uppercase">{ins.id}</td>
                            <td className="p-4 text-zinc-400">{ins.orderId}</td>
                            <td className="p-4 uppercase text-white">{ins.itemId}</td>
                            <td className="p-4">
                              <span className={`inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                                ins.status === 'PASSED' ? 'bg-emerald-950 text-emerald-400 border-emerald-900' :
                                ins.status === 'FAILED' ? 'bg-red-950 text-red-400 border-red-900' :
                                'bg-amber-955/20 text-amber-500 border-amber-500/20 animate-pulse'
                              }`}>
                                {ins.status}
                              </span>
                            </td>
                            <td className="p-4 text-right">
                              {isPending ? (
                                <div className="inline-flex space-x-2">
                                  <button
                                    onClick={async () => {
                                      addLog('AUTH', `Submitting PASS decision for order ${ins.orderId}`, 'info');
                                      try {
                                        await submitInspectionMut({
                                          variables: {
                                            orderId: ins.orderId,
                                            decision: 'PASS',
                                            checklist: ins.checklist || [],
                                            photoUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=600'
                                          }
                                        });
                                        addLog('AUTH', `Decision PASS submitted successfully.`, 'success');
                                      } catch (err: any) {
                                        addLog('AUTH', `Failed to submit decision: ${err.message}`, 'error');
                                      }
                                    }}
                                    className="bg-emerald-500 hover:bg-emerald-600 text-black font-display font-extrabold uppercase text-[10px] px-3.5 py-2 rounded-xl transition-all"
                                  >
                                    Verify Pass
                                  </button>
                                  <button
                                    onClick={async () => {
                                      addLog('AUTH', `Submitting FAIL decision for order ${ins.orderId}`, 'warn');
                                      try {
                                        await submitInspectionMut({
                                          variables: {
                                            orderId: ins.orderId,
                                            decision: 'FAIL',
                                            checklist: ins.checklist || [],
                                            photoUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=600'
                                          }
                                        });
                                        addLog('AUTH', `Decision FAIL submitted successfully.`, 'success');
                                      } catch (err: any) {
                                        addLog('AUTH', `Failed to submit decision: ${err.message}`, 'error');
                                      }
                                    }}
                                    className="bg-red-500 hover:bg-red-600 text-black font-display font-extrabold uppercase text-[10px] px-3.5 py-2 rounded-xl transition-all"
                                  >
                                    Verify Fail
                                  </button>
                                </div>
                              ) : (
                                <span className="text-zinc-500 text-[11px] font-mono">
                                  Decision: {ins.decision || 'N/A'}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        ))}

      </AnimatePresence>

      {/* Footer copyright */}
      <footer className="border-t border-zinc-950 py-8 bg-[#020202] text-center shrink-0">
        <span className="text-[10px] text-zinc-650 font-mono tracking-wider uppercase">
          DRIPLOCK RESALE SYSTEM | OVER-ENGINEERED PLATFORM
        </span>
      </footer>

    </div>
  )
}
