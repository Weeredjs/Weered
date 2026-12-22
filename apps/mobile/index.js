import { registerRootComponent } from "expo";

import App from "./App";

// registerRootComponent wires AppRegistry for both the dev client and a
// release build, so there is no separate entry for each.
registerRootComponent(App);
