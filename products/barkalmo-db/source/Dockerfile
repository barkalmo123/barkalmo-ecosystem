# Barkalmo DB v0.3 - no npm dependencies, so no install step is needed.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=10000
COPY package.json ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts
EXPOSE 10000
CMD ["node", "src/server.js"]
