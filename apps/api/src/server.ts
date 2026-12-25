import { createApp, resolvePort } from "./app.js";

const port = resolvePort(process.env.PORT);

createApp().listen(port, () => {
  console.log(`api listening on port ${port}`);
});
