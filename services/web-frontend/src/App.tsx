import React, { useState, useEffect, useRef } from 'react'
import { useQuery, useMutation, gql } from '@apollo/client'
import { motion, AnimatePresence } from 'framer-motion'
import { 
  Search, ShoppingBag, Sparkles, Activity, CheckCircle2, 
  XCircle, AlertCircle, RefreshCw, Terminal, ArrowRight, 
  Database, CreditCard, Layers, ShieldAlert, Cpu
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
  mutation CreateOrder($userId: String!, $itemId: String!, $price: Float!) {
    createOrder(userId: $userId, itemId: $itemId, price: $price) {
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

interface LogEntry {
  id: string
  time: string
  source: 'GATEWAY' | 'ORDER-SRV' | 'PAYMENT-SRV' | 'TEMPORAL' | 'KAFKA'
  message: string
  type: 'info' | 'success' | 'warn' | 'error'
}

export default function App() {
  const [searchQuery, setSearchQuery] = useState('Yeezy')
  const [selectedUser, setSelectedUser] = useState('user_graphql')
  const [userName, setUserName] = useState('Jan Lancelot')
  const [isRegistering, setIsRegistering] = useState(false)
  const [activeOrder, setActiveOrder] = useState<string | null>(null)
  const [activeOrderPrice, setActiveOrderPrice] = useState<number>(0)
  const [logs, setLogs] = useState<LogEntry[]>([])
  
  const terminalEndRef = useRef<HTMLDivElement>(null)

  // --- GraphQL Queries ---
  const { data: recData, loading: recLoading } = useQuery(GET_RECOMMENDATIONS, {
    variables: { query: searchQuery, limit: 3 },
    skip: !searchQuery,
  })

  const { data: orderData, startPolling, stopPolling } = useQuery(GET_ORDER, {
    variables: { orderId: activeOrder || '' },
    skip: !activeOrder,
    pollInterval: 800,
  })

  // --- GraphQL Mutations ---
  const [registerUserMut] = useMutation(REGISTER_USER)
  const [createOrderMut] = useMutation(CREATE_ORDER)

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
    setLogs((prev) => [...prev.slice(-30), newLog]) // Keep last 30 logs
  }

  // Scroll terminal logs automatically
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [logs])

  // System startup greeting log
  useEffect(() => {
    addLog('GATEWAY', 'API Gateway initialized. Composing unified supergraph.', 'success')
    addLog('ORDER-SRV', 'Temporal Order worker running. Queue: order-fulfillment-tasks', 'info')
    addLog('PAYMENT-SRV', 'Go Payment engine initialized. Port: 50052', 'info')
    addLog('KAFKA', 'Debezium Connect tailing WAL changes on orders table.', 'success')
  }, [])

  // Handle User Registration
  const handleRegisterUser = async () => {
    setIsRegistering(true)
    const email = `${selectedUser}@resale-sneakers.com`
    addLog('GATEWAY', `Registering user ${selectedUser} (${userName}) via GraphQL mutation...`, 'info')
    try {
      await registerUserMut({
        variables: { id: selectedUser, email, name: userName }
      })
      addLog('GATEWAY', `User successfully registered: ${selectedUser}`, 'success')
    } catch (err: any) {
      addLog('GATEWAY', `User registration failed: ${err.message}`, 'error')
    } finally {
      setIsRegistering(false)
    }
  }

  // Handle Order Placement (Checkout Saga Trigger)
  const handlePlaceOrder = async (itemName: string, itemPrice: number) => {
    addLog('GATEWAY', `Triggering createOrder mutation for ${itemName} ($${itemPrice.toFixed(2)})`, 'info')
    setActiveOrder(null)
    setActiveOrderPrice(itemPrice)
    
    try {
      const res = await createOrderMut({
        variables: { userId: selectedUser, itemId: itemName, price: itemPrice }
      })
      
      const orderId = res.data.createOrder.orderId
      const initialStatus = res.data.createOrder.status
      
      addLog('TEMPORAL', `Workflow triggered! RunID successfully attached. OrderID: ${orderId}`, 'info')
      addLog('ORDER-SRV', `Order inserted in Postgres as PENDING. Initiating Saga.`, 'info')
      
      setActiveOrder(orderId)
      startPolling(800)
    } catch (err: any) {
      addLog('GATEWAY', `Checkout submission failed: ${err.message}`, 'error')
    }
  }

  // Monitor Order State Changes
  const orderStatus = orderData?.order?.status
  useEffect(() => {
    if (!activeOrder || !orderStatus) return

    addLog('ORDER-SRV', `Saga status query: ${activeOrder} -> ${orderStatus}`, 'info')

    if (orderStatus === 'PAID') {
      addLog('PAYMENT-SRV', 'Transaction successfully processed and captured.', 'success')
      addLog('TEMPORAL', `Saga FulfillOrderWorkflow completed successfully.`, 'success')
      addLog('KAFKA', `CDC Event: order ${activeOrder} status updated to PAID -> Streamed to Kafka`, 'success')
      stopPolling()
    } else if (orderStatus === 'FAILED' || orderStatus.includes('DECLINED') || orderStatus.includes('FAIL')) {
      if (activeOrderPrice === 999.0) {
        addLog('PAYMENT-SRV', 'Card declined: Insufficient funds ($999.00 check trigger)', 'error')
        addLog('TEMPORAL', 'ProcessPayment activity failed. Running CancelOrder compensating action...', 'warn')
        addLog('ORDER-SRV', 'Compensating activity completed: status reverted to FAILED in DB.', 'warn')
        addLog('TEMPORAL', 'Saga checkout aborted. Clean compensating rollback complete.', 'error')
      } else {
        addLog('TEMPORAL', 'Checkout execution aborted.', 'error')
      }
      stopPolling()
    }
  }, [orderStatus, activeOrder])

  // Helper helper to determine step status
  const getStepStatus = (step: 'INIT' | 'PAYMENT' | 'CDC' | 'CONFIRM') => {
    if (!activeOrder) return 'idle'
    
    switch (step) {
      case 'INIT':
        return 'success'
      case 'PAYMENT':
        if (!orderStatus) return 'running'
        if (orderStatus === 'PAID') return 'success'
        if (orderStatus === 'FAILED' || orderStatus.includes('DECLINED')) return 'error'
        return 'running'
      case 'CDC':
        if (orderStatus === 'PAID') return 'success'
        if (orderStatus === 'FAILED' || orderStatus.includes('DECLINED')) return 'error'
        return 'idle'
      case 'CONFIRM':
        if (orderStatus === 'PAID') return 'success'
        if (orderStatus === 'FAILED' || orderStatus.includes('DECLINED')) return 'error'
        return 'idle'
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-slate-100 flex flex-col font-sans selection:bg-purple-500/30">
      
      {/* --- Top Premium Header Bar --- */}
      <header className="border-b border-slate-800/80 bg-slate-950/45 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-gradient-to-tr from-purple-600 to-indigo-600 rounded-xl shadow-lg shadow-purple-500/20">
              <ShoppingBag className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-purple-400 via-indigo-200 to-white bg-clip-text text-transparent m-0 p-0 leading-none">
                KICK-DROP
              </h1>
              <span className="text-[10px] uppercase font-mono tracking-widest text-purple-400">
                Saga Orchestrated Resale Engine
              </span>
            </div>
          </div>
          
          <div className="flex items-center space-x-6">
            <div className="flex items-center space-x-2 bg-slate-900/80 border border-slate-850 px-3 py-1.5 rounded-full text-xs font-mono">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              <span className="text-slate-400">Edge Gateway: 4000</span>
            </div>
          </div>
        </div>
      </header>

      {/* --- Main Dashboard Body --- */}
      <main className="flex-1 max-w-7xl mx-auto px-6 py-8 w-full grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* --- Left Column: Search & Profiles (7 cols) --- */}
        <section className="lg:col-span-7 space-y-8">
          
          {/* User Registration & Profile Config */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md">
            <div className="flex items-center space-x-2.5 mb-4">
              <Layers className="w-5 h-5 text-indigo-400" />
              <h2 className="text-base font-semibold text-slate-200 m-0">User Profile Setup</h2>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1.5">User ID</label>
                <select 
                  value={selectedUser}
                  onChange={(e) => setSelectedUser(e.target.value)}
                  className="w-full bg-slate-950/80 border border-slate-850 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-purple-500"
                >
                  <option value="user_graphql">user_graphql (Test profile)</option>
                  <option value="user_john">user_john (Temporal test)</option>
                  <option value="user_alice">user_alice</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1.5">Full Name</label>
                <input 
                  type="text" 
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  className="w-full bg-slate-950/80 border border-slate-850 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-purple-500"
                />
              </div>

              <button
                onClick={handleRegisterUser}
                disabled={isRegistering}
                className="w-full bg-indigo-600/90 hover:bg-indigo-600 text-white rounded-xl py-2 px-4 text-sm font-medium transition-all shadow-md shadow-indigo-600/25 flex items-center justify-center space-x-2"
              >
                {isRegistering ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <span>Register/Update</span>
                )}
              </button>
            </div>
          </div>

          {/* Vector Similarity Sneakers Catalog Finder */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center space-x-2.5">
                <Sparkles className="w-5 h-5 text-purple-400" />
                <h2 className="text-base font-semibold text-slate-200 m-0">Vector Catalog recommendations</h2>
              </div>
              <span className="text-[10px] font-mono bg-purple-950/50 border border-purple-900/80 px-2 py-0.5 rounded text-purple-400">
                Qdrant DB Cosine Similarity
              </span>
            </div>

            {/* Keyword Similarity Search Bar */}
            <div className="relative mb-6">
              <Search className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search catalog (e.g. Yeezy, Jordan, Supreme)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-950/60 border border-slate-850 pl-11 pr-4 py-3 rounded-xl text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/50 text-slate-200"
              />
            </div>

            {/* Search items loading list */}
            {recLoading ? (
              <div className="flex flex-col items-center justify-center py-12 space-y-3">
                <RefreshCw className="w-6 h-6 animate-spin text-purple-400" />
                <span className="text-xs text-slate-500 font-mono">Querying vector embeddings...</span>
              </div>
            ) : (
              <div className="space-y-4">
                {recData?.recommendations?.map((item: any, idx: number) => (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    className="group flex items-center justify-between p-4 bg-slate-950/55 border border-slate-850 hover:border-slate-800 rounded-xl transition-all"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="text-sm font-semibold text-slate-200 group-hover:text-purple-400 transition-colors">
                          {item.name}
                        </span>
                        <span className="text-[9px] font-mono text-emerald-400 bg-emerald-950/30 px-1.5 py-0.5 rounded">
                          Sim Score: {item.score ? item.score.toFixed(4) : '1.000'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 pr-4">{item.description}</p>
                    </div>

                    <div className="flex items-center space-x-3 shrink-0">
                      {/* Price labels setup */}
                      <span className="text-sm font-mono font-bold text-slate-300">
                        {item.name.includes("Air Mag") ? "$999.00" : "$220.00"}
                      </span>
                      <button
                        onClick={() => handlePlaceOrder(item.name, item.name.includes("Air Mag") ? 999.0 : 220.0)}
                        className="bg-purple-600 hover:bg-purple-500 text-white rounded-lg px-3 py-1.5 text-xs font-semibold flex items-center space-x-1 shadow-md shadow-purple-600/10 transition-all"
                      >
                        <span>Buy</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* --- Right Column: Visualizer & Logs (5 cols) --- */}
        <section className="lg:col-span-5 space-y-8 flex flex-col min-h-[500px]">
          
          {/* Active Saga Stepper Workflow Panel */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md">
            <div className="flex items-center space-x-2.5 mb-5">
              <Activity className="w-5 h-5 text-indigo-400" />
              <h2 className="text-base font-semibold text-slate-200 m-0">Temporal Saga Workflow Status</h2>
            </div>

            {activeOrder ? (
              <div className="space-y-6">
                
                {/* Active Checkout ID Label */}
                <div className="bg-slate-950 border border-slate-850 p-3.5 rounded-xl flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono uppercase text-slate-400">Target Order ID</span>
                    <p className="text-xs font-mono text-slate-200">{activeOrder}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-mono uppercase text-slate-400 block">Saga State</span>
                    <span className={`text-[10px] font-mono font-bold uppercase ${
                      orderStatus === 'PAID' ? 'text-green-400' :
                      orderStatus === 'FAILED' ? 'text-red-400' : 'text-yellow-400 animate-pulse'
                    }`}>
                      {orderStatus || 'PENDING'}
                    </span>
                  </div>
                </div>

                {/* --- Vertical Stepper Trace --- */}
                <div className="relative pl-6 border-l border-slate-800 space-y-6">
                  
                  {/* Step 1: Postgres Insertion */}
                  <div className="relative">
                    <span className={`absolute -left-[31px] top-0.5 p-1 rounded-full border ${
                      getStepStatus('INIT') === 'success' ? 'bg-green-950/80 border-green-500 text-green-400' : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}>
                      <Database className="w-3.5 h-3.5" />
                    </span>
                    <div className="space-y-0.5">
                      <h3 className="text-xs font-semibold text-slate-250">CreateOrderActivity (Postgres)</h3>
                      <p className="text-[11px] text-slate-400">Order successfully written to Database as PENDING.</p>
                    </div>
                  </div>

                  {/* Step 2: Payment capture */}
                  <div className="relative">
                    <span className={`absolute -left-[31px] top-0.5 p-1 rounded-full border ${
                      getStepStatus('PAYMENT') === 'success' ? 'bg-green-950/80 border-green-500 text-green-400' :
                      getStepStatus('PAYMENT') === 'error' ? 'bg-red-950/80 border-red-500 text-red-400' :
                      getStepStatus('PAYMENT') === 'running' ? 'bg-yellow-950/80 border-yellow-500 text-yellow-400 animate-pulse' :
                      'bg-slate-900 border-slate-800 text-slate-500'
                    }`}>
                      <CreditCard className="w-3.5 h-3.5" />
                    </span>
                    <div className="space-y-0.5">
                      <h3 className="text-xs font-semibold text-slate-250">ProcessPaymentActivity (gRPC)</h3>
                      <p className="text-[11px] text-slate-400">Calls Payment Service to reserve/charge purchase amount.</p>
                    </div>
                  </div>

                  {/* Step 3: Debezium CDC and Kafka event */}
                  <div className="relative">
                    <span className={`absolute -left-[31px] top-0.5 p-1 rounded-full border ${
                      getStepStatus('CDC') === 'success' ? 'bg-green-950/80 border-green-500 text-green-400' :
                      getStepStatus('CDC') === 'error' ? 'bg-red-950/30 border-red-900 text-red-500' :
                      'bg-slate-900 border-slate-800 text-slate-500'
                    }`}>
                      <Cpu className="w-3.5 h-3.5" />
                    </span>
                    <div className="space-y-0.5">
                      <h3 className="text-xs font-semibold text-slate-250">Debezium CDC + Kafka stream</h3>
                      <p className="text-[11px] text-slate-400">Postgres WAL logical update streamed directly to Kafka broker.</p>
                    </div>
                  </div>

                  {/* Step 4: Final Confirmation */}
                  <div className="relative">
                    <span className={`absolute -left-[31px] top-0.5 p-1 rounded-full border ${
                      getStepStatus('CONFIRM') === 'success' ? 'bg-green-950/80 border-green-500 text-green-400' :
                      getStepStatus('CONFIRM') === 'error' ? 'bg-red-950/80 border-red-500 text-red-400' :
                      'bg-slate-900 border-slate-800 text-slate-500'
                    }`}>
                      {getStepStatus('CONFIRM') === 'error' ? (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <div className="space-y-0.5">
                      <h3 className="text-xs font-semibold text-slate-250">
                        {orderStatus === 'FAILED' ? 'CancelOrderActivity (Compensation)' : 'ConfirmOrderActivity (Paid)'}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {orderStatus === 'FAILED' 
                          ? 'Rollback: Order status marked as FAILED in Database.' 
                          : 'Saga completed. Order marked as PAID in Database.'}
                      </p>
                    </div>
                  </div>

                </div>

              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-slate-500 border border-dashed border-slate-800 rounded-xl">
                <ShoppingBag className="w-8 h-8 mb-2 opacity-50" />
                <span className="text-xs font-mono">No active Saga transaction. Place an order to start.</span>
              </div>
            )}
          </div>

          {/* Dev Terminal Logs Console Panel */}
          <div className="bg-slate-950 border border-slate-850 rounded-2xl flex-1 flex flex-col overflow-hidden min-h-[250px] shadow-2xl">
            <div className="bg-slate-900/60 border-b border-slate-850 px-4 py-3 flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2">
                <Terminal className="w-4 h-4 text-purple-400" />
                <span className="text-xs font-mono text-slate-350">System Logs Terminal</span>
              </div>
              <button 
                onClick={() => setLogs([])}
                className="text-[10px] font-mono text-slate-500 hover:text-slate-300"
              >
                Clear
              </button>
            </div>

            <div className="flex-1 p-4 font-mono text-xs overflow-y-auto space-y-2.5 max-h-[300px]">
              <AnimatePresence initial={false}>
                {logs.length === 0 ? (
                  <span className="text-slate-600 text-[11px]">System idle. Awaiting checkout actions...</span>
                ) : (
                  logs.map((log) => (
                    <motion.div
                      key={log.id}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex items-start space-x-2"
                    >
                      <span className="text-slate-500 shrink-0 text-[10px]">{log.time}</span>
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
                        log.type === 'error' ? 'text-red-400' : 'text-slate-300'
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
        </section>

      </main>

      <footer className="border-t border-slate-900 py-6 bg-slate-950/40 text-center shrink-0">
        <span className="text-xs text-slate-500 font-mono">
          Kick-Drop Resale System Dashboard | Over-Engineered Architecture
        </span>
      </footer>

    </div>
  )
}
