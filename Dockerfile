FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
# glibc malloc fragments badly under ONNX inference (every batch has a different tensor
# shape), so RSS climbs past the 512 MB free instance. jemalloc hands freed pages back.
RUN apt-get update \
  && apt-get install -y --no-install-recommends libjemalloc2 \
  && rm -rf /var/lib/apt/lists/* \
  && ln -s "$(find /usr/lib -name libjemalloc.so.2 | head -n 1)" /usr/local/lib/libjemalloc.so.2
ENV LD_PRELOAD=/usr/local/lib/libjemalloc.so.2
ENV MALLOC_CONF=background_thread:true,dirty_decay_ms:1000,muzzy_decay_ms:0
WORKDIR /app
ENV NODE_ENV=production
# Keep V8 well inside the 512 MB free instance; the ONNX model needs the rest.
ENV NODE_OPTIONS=--max-old-space-size=256
COPY --from=build /app/package*.json ./
COPY --from=build /app/server ./server
COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/node_modules ./node_modules
WORKDIR /app/server
EXPOSE 4000
CMD ["node", "src/index.js"]
