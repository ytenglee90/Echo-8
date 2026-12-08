import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { agentOptionsScenario } from "../e2e/helpers/agent-options-scenario.ts";
agentOptionsScenario(pathToFileURL(resolve("artifacts/Echo-8.html")).href);
