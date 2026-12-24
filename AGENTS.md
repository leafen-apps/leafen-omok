# Working on this code

An app for [Leafen](https://github.com/leafen-org/leafen), on its app platform.

- `leafen-service-app.json` says what it is and what it may reach. `ui/` is its
  screen, `worker/` what runs on the server, `data/` the steps of its database.
- `worker/host.go`, `ui/leafen.js` and `ui/leafen-doc.js` are copies of Leafen's
  SDK. Don't change them here.
- Every word people read is in `ui/locales/`, English first.
- A step in `data/` that went out never changes: add the next.
- Keep the rules apart from drawing, and test them.
- Build the worker, which needs only Go:

      cd worker && GOOS=wasip1 GOARCH=wasm go build -buildmode=c-shared -o ../workers/main.wasm .

- `leafen app build` packs the app, and `leafen app dev` tries it on a Leafen of
  its own.
- Say what you tried and what you did not.
