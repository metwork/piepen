FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force && mkdir /data && chown node:node /data
COPY server.mjs ./
COPY server ./server
COPY shared ./shared
COPY web ./web
COPY scripts ./scripts
USER node
ENV FM_BIND=0.0.0.0 FM_PORT=5173 FM_DATA=/data
EXPOSE 5173
CMD ["node","server.mjs"]
