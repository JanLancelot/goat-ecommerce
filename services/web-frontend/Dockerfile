# ---- Build Stage ----
FROM node:20-alpine AS builder

WORKDIR /app

# Accept gateway URL at build time; defaults to /api so nginx can proxy it
ARG VITE_GATEWAY_URL=http://gateway:4000/
ENV VITE_GATEWAY_URL=$VITE_GATEWAY_URL

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- Production Stage ----
FROM nginx:stable-alpine

# Copy SPA assets
COPY --from=builder /app/dist /usr/share/nginx/html

# Use custom nginx config that handles SPA routing
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
