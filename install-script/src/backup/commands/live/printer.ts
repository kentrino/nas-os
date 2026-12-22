import { plain, type Printer, type TerminalOutput } from "hacksh/printer";

export function livePrinter(stderr: TerminalOutput = process.stderr): Printer {
  const normal = plain({ stderr });
  if (!stderr.isTTY) return normal;

  // ssh -tt disables terminal output processing while reading stdin. A bare LF
  // then moves down one row without returning to column zero.
  const ssh = plain({
    stderr: {
      isTTY: true,
      get columns() {
        return stderr.columns;
      },
      write: (text) => stderr.write(text.replace(/(?<!\r)\n/g, "\r\n")),
    },
  });
  return {
    print: (event) => (event.type === "exec-output" ? ssh : normal).print(event),
  };
}
