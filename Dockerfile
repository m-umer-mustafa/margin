FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
# Keep V8 well inside the 512 MB free instance; the ONNX model needs the rest.
ENV NODE_OPTIONS=--max-old-space-size=256
# glibc gives every native thread its own malloc arena; cap them so RSS stays flat.
ENV MALLOC_ARENA_MAX=2
COPY --from=build /app/package*.json ./
COPY --from=build /app/server ./server
COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/node_modules ./node_modules
WORKDIR /app/server
EXPOSE 4000
CMD ["node", "src/index.js"]
