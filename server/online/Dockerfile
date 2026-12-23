FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY relay.mjs censor.mjs ./
USER node
CMD ["node", "relay.mjs"]
