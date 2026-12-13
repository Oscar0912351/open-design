FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force \
    && install -d -m 700 -o node -g node /app/.local
COPY dist/ ./dist/
COPY fixtures/manifest.json ./fixtures/
COPY fixtures/visual/ ./fixtures/visual/
ENV NODE_ENV=production OPEN_DESIGN_CONTAINER=1 PORT=8787 OPEN_DESIGN_ORIGIN=https://design.ossidev.dk
USER node
CMD ["node", "dist/scripts/start.js"]
