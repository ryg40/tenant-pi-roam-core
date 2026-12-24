#!/usr/bin/env node
import { setupCli } from "./cli/setup.ts";
import { endWithError } from "./cli/startup-error.ts";
import { main } from "./main.ts";

setupCli();
main(process.argv.slice(2)).catch(endWithError);
