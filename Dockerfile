# The browser half is the same for every kind of processor, so it is built only once.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /game
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /game
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5173 RECORDINGS=/recordings SAVES=/recordings/crews
COPY --from=build /game/package.json ./
COPY --from=build /game/node_modules/ws node_modules/ws
COPY --from=build /game/dist dist
COPY --from=build /game/src src
RUN mkdir /recordings && chown node:node /recordings
USER node
EXPOSE 5173
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:5173/').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/server/main.ts"]
