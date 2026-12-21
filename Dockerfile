FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY frontend ./frontend
COPY backend ./backend
COPY shared ./shared
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY backend ./backend
COPY shared ./shared
COPY database ./database
COPY scripts ./scripts
USER node
EXPOSE 3001
CMD ["sh", "-c", "node scripts/docker-setup.ts && exec node backend/server.ts"]
