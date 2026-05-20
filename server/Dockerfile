FROM node:20-bookworm-slim AS deps
WORKDIR /app
# better-sqlite3 needs python + a C++ toolchain to build native binding.
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:20-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN mkdir -p /data
COPY --from=deps  /app/node_modules ./node_modules
COPY --from=build /app/dist         ./dist
COPY package.json .
EXPOSE 4000
ENV DATABASE_PATH=/data/codraft.db
VOLUME ["/data"]
CMD ["node", "dist/index.js"]
