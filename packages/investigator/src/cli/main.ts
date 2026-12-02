import * as fsSync from "node:fs";
import * as fsPromises from "node:fs/promises";
import { readDotEnv } from "../config.js";
import { run as runInvestigate } from "./investigateCommand.js";
import { run as runPrecompute } from "./precomputeCommand.js";

const USAGE =
  "Usage: spectral-investigator <command> [options]\n\nCommands:\n" +
  '  investigate --bundle <file> --question "<text>" [--out <file>] [--max-prompt-tokens <n>]\n' +
  "  precompute --manifest <file> --out <dir> [--min-interval-ms <n>] [--max-prompt-tokens <n>]\n";

/** Dispatches argv (without node and script path) to a command and returns the exit code. */
export async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  const stdout = (text: string): void => void process.stdout.write(text);
  const stderr = (text: string): void => void process.stderr.write(text);
  if (command === "investigate") {
    return runInvestigate(rest, {
      readFile: (path) => fsSync.readFileSync(path, "utf8"),
      writeFile: (path, content) => fsSync.writeFileSync(path, content),
      stdout,
      stderr,
      readEnvFile: readDotEnv,
    });
  }
  if (command === "precompute") {
    return runPrecompute([...rest], {
      fs: {
        readFile: (path) => fsPromises.readFile(path, "utf8"),
        writeFile: (path, data) => fsPromises.writeFile(path, data),
        mkdir: (path, options) => fsPromises.mkdir(path, options),
        rename: (from, to) => fsPromises.rename(from, to),
        readdir: (path) => fsPromises.readdir(path),
        rm: (path, options) => fsPromises.rm(path, options),
      },
      stdout: process.stdout,
      stderr: process.stderr,
      cwd: process.cwd(),
      readEnvFile: readDotEnv,
    });
  }
  const problem = command === undefined ? "Missing command." : `Unknown command: ${command}`;
  stderr(`${problem}\n${USAGE}`);
  return 2;
}
