import os
import logging
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from qdrant_client import QdrantClient
from qdrant_client.http import models
import hashlib
import numpy as np

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("recommendation-service")

app = FastAPI(title="Recommendation Service", version="1.0")

# Read configurations
QDRANT_HOST = os.getenv("QDRANT_HOST", "localhost")
QDRANT_PORT = int(os.getenv("QDRANT_PORT", "6335"))
COLLECTION_NAME = "sneakers"
VECTOR_DIM = 128

# Connect to Qdrant
logger.info(f"Connecting to Qdrant at {QDRANT_HOST}:{QDRANT_PORT}...")
qdrant = QdrantClient(host=QDRANT_HOST, port=QDRANT_PORT)

# Helper: Generate semantic text embeddings via character n-gram feature hashing
def get_text_embedding(text: str, dim: int = VECTOR_DIM) -> list:
    words = text.lower().split()
    if not words:
        words = ["empty"]
    
    vec = np.zeros(dim)
    for i, word in enumerate(words):
        weight = 2.0 if i == 0 else 1.0
        # Character 2-grams and 3-grams for semantic string overlap
        padded = f"#{word}#"
        ngrams = [padded[j:j+2] for j in range(len(padded)-1)] + [padded[j:j+3] for j in range(len(padded)-2)]
        for ng in ngrams:
            idx = int(hashlib.md5(ng.encode('utf-8')).hexdigest(), 16) % dim
            sign = 1 if (int(hashlib.sha256(ng.encode('utf-8')).hexdigest(), 16) % 2) == 0 else -1
            vec[idx] += sign * weight
    
    norm = np.linalg.norm(vec)
    if norm > 0:
        vec = vec / norm
    return vec.tolist()

# Ensure collection exists on startup
@app.on_event("startup")
def startup_event():
    try:
        collections_resp = qdrant.get_collections()
        collection_names = [c.name for c in collections_resp.collections]
        if COLLECTION_NAME not in collection_names:
            logger.info(f"Creating Qdrant collection: {COLLECTION_NAME}")
            qdrant.create_collection(
                collection_name=COLLECTION_NAME,
                vectors_config=models.VectorParams(
                    size=VECTOR_DIM,
                    distance=models.Distance.COSINE
                )
            )
            # Add some seed catalog items
            seed_items = [
                {"id": 1, "name": "Nike Air Jordan 1 Retro High", "desc": "Classic basketball high top sneakers in red and black colorway"},
                {"id": 2, "name": "Adidas Yeezy Boost 350 V2", "desc": "Comfortable lifestyle sneakers designed by Kanye West, primeknit upper"},
                {"id": 3, "name": "Nike Air Force 1 Low", "desc": "Iconic low top white leather shoes, comfortable street style staple"},
                {"id": 4, "name": "Supreme Box Logo Hoodie Black", "desc": "Limited drop supreme streetwear item, heavyweight cotton fleece"},
                {"id": 5, "name": "Jordan 4 Retro Military Blue", "desc": "Retro style Jordans with blue accents and mesh panels"}
            ]
            
            points = []
            for item in seed_items:
                embedding = get_text_embedding(f"{item['name']} {item['desc']}")
                points.append(
                    models.PointStruct(
                        id=item["id"],
                        vector=embedding,
                        payload=item
                    )
                )
            
            qdrant.upsert(collection_name=COLLECTION_NAME, points=points)
            logger.info("Seed sneakers catalog indexed successfully into Qdrant.")
    except Exception as e:
        logger.error(f"Failed to initialize Qdrant collections: {e}")

class SneakerItem(BaseModel):
    id: int
    name: str
    description: str

@app.post("/index")
def index_item(item: SneakerItem):
    try:
        text = f"{item.name} {item.description}"
        vector = get_text_embedding(text)
        qdrant.upsert(
            collection_name=COLLECTION_NAME,
            points=[
                models.PointStruct(
                    id=item.id,
                    vector=vector,
                    payload={"id": item.id, "name": item.name, "desc": item.description}
                )
            ]
        )
        return {"status": "SUCCESS", "message": f"Product {item.id} indexed."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/recommend")
def recommend(query: str, limit: int = 3):
    try:
        vector = get_text_embedding(query)
        search_result = qdrant.search(
            collection_name=COLLECTION_NAME,
            query_vector=vector,
            limit=limit
        )
        
        recommendations = []
        for hit in search_result:
            recommendations.append({
                "id": hit.id,
                "score": hit.score,
                "name": hit.payload.get("name"),
                "description": hit.payload.get("desc")
            })
        return {"query": query, "recommendations": recommendations}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
