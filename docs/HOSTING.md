# The lasting server

The game runs on Todd's Umbrel as an app, and players reach it through a Cloudflare Tunnel on Todd's domain.

- This repository is also an Umbrel community app store: `umbrel-app-store.yml`, and the app in `grotworks-game/`.
- `Dockerfile` makes the server's container. Pushing a tag such as `v0.1.0` has GitHub build it (`.github/workflows/image.yml`).
- The tunnel goes straight to the container, so players need no Umbrel login. Todd has also switched off Umbrel's login for the app's page on the home network.
- `HOST_KEY` is the password Umbrel shows for the app. `MOST_CREWS` caps crews at once, and nobody coming through the tunnel may hold more than a third of them. Other limits on abuse (messages a second, connections, time to join) are under `net` in `src/tuning.ts`. Recordings are in the app's data folder.
- Crews' brass and fittings are kept as one small file for each crew code, in `crews/` inside the recordings folder (`SAVES`). Deleting that folder wipes every crew's progress, so keep it when clearing out recordings.

## Setting it up

1. Umbrel, App Store, Community App Stores: add `https://github.com/devcal1/grotworks`, then install Grotworks.
2. Install Umbrel's Cloudflare Tunnel app and give it the token of a tunnel made in the Cloudflare dashboard.
3. In that tunnel, add a published application: the chosen subdomain, with the service `http://grotworks-game_server_1:5173`.
4. The host's link is the public address with `/?host=` and the app's password after it. Keep it private.

## Releasing a change

1. Raise the version in `package.json`, `grotworks-game/umbrel-app.yml` and the image in `grotworks-game/docker-compose.yml`.
2. Commit, tag it `v` and the version, and push the tag first. Push `main` once GitHub has built the image.
3. Umbrel then offers the update. Installing it ends any dive under way.
