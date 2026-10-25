# Stage 1: Install dependencies
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Stage 2: Production image
FROM node:22-alpine
RUN apk add --no-cache aria2

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# The image already ships a non-root 'node' user with UID 1000 (matching the
# host user), so the /home/hp_server/media bind mount is writable.
RUN mkdir -p data logs && chown -R node:node /app

EXPOSE 5000

USER node

CMD ["node", "server.js"]
