FROM node:24-bookworm AS dependencies
WORKDIR /app/store
COPY store/package*.json ./
RUN npm ci --omit=dev
FROM node:24-bookworm-slim
WORKDIR /app/store
COPY --from=dependencies /app/store/node_modules ./node_modules
RUN mkdir -p data/assets && chown -R node:node data
COPY store/*.js ./
COPY store/migrations/*.js ./migrations/
COPY storefront/ /app/storefront/
USER node
EXPOSE 3000
CMD ["node", "index.js"]
