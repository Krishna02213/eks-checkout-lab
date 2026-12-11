# Start from the official Node.js 22 image on Alpine Linux (small and minimal).
FROM node:22-alpine

# All following commands run inside /app in the image.
WORKDIR /app

# Copy only package.json and package-lock.json first, so Docker can cache the
# installed dependencies and skip "npm ci" when only source code changes.
COPY package*.json ./
# Install exact locked versions, production dependencies only (no dev tools).
RUN npm ci --omit=dev

# Copy the rest of the app source (minus .dockerignore entries), owned by the
# non-root "node" user that the base image provides.
COPY --chown=node:node . .

# Run as the unprivileged "node" user instead of root (safer).
USER node

# Document the ports the services listen on: website 3000, cart 3001, order 3002.
EXPOSE 3000 3001 3002

# Default command: start the website. Kubernetes and compose override this to
# start cart, order or worker from the same image.
CMD ["npm", "start"]
