/** Lightweight, lossless shell highlighting; no shell execution or HTML parsing. */
export type CommandTone =
  "plain" | "command" | "argument" | "flag" | "value" | "operator" | "comment";
export type CommandToken = { text: string; tone: CommandTone };

const verbs = new Set(
  (
    "get describe apply delete create edit patch replace expose run exec logs " +
    "rollout scale port-forward config set unset show list status version help " +
    "pull push build tag images ps start stop restart rm rmi inspect compose " +
    "install update upgrade remove search init clone add commit checkout switch " +
    "branch merge rebase fetch diff reset stash remote pushd popd enable disable " +
    "service reload daemon-reload systemctl up down plan validate output destroy " +
    "login logout sync refresh wait watch cp mv attach detach rename label annotate"
  ).split(" "),
);
const resources = new Set(
  (
    "pod pods po deployment deployments deploy service services svc node nodes " +
    "namespace namespaces ns secret secrets configmap configmaps cm ingress " +
    "persistentvolume persistentvolumeclaim pv pvc job jobs cronjob cronjobs " +
    "statefulset statefulsets daemonset daemonsets replicasets endpoints " +
    "container containers image volume network context cluster user account"
  ).split(" "),
);
// Common switches that consume a following value. Other flags are colored,
// but are not assumed to require a value (e.g. -A, --all, --force).
const valueFlags = new Set(
  (
    "-o --output -n --namespace --context -f --file --filename -c --container " +
    "-p --port --name --label -l --selector -t --tag --format --host -H " +
    "--from-literal --from-file --replicas --timeout --since --tail " +
    "--config --kubeconfig --server --user --password --username --image " +
    "--target --platform --network --volume -v -w --workdir --env -e " +
    "--filter --sort-by --field-selector --type --patch --strategy " +
    "--revision --resource-version -m --message -b --branch -C --chdir"
  ).split(" "),
);
const operators = [
  "&&",
  "||",
  ">>",
  "<<",
  ";&",
  "|",
  ";",
  ">",
  "<",
  "&",
  "(",
  ")",
];
const operatorAt = (source: string, pos: number) =>
  operators.find((op) => source.startsWith(op, pos));

export function tokenizeCommand(source: string): CommandToken[] {
  const tokens: CommandToken[] = [];
  const emit = (text: string, tone: CommandTone = "plain") => {
    if (text) tokens.push({ text, tone });
  };
  let i = 0;
  let commandHead = true;
  let expectingValue = false;
  let optionEnd = false;
  let actionSeen = false;
  const reset = () => {
    commandHead = true;
    expectingValue = false;
    optionEnd = false;
    actionSeen = false;
  };
  while (i < source.length) {
    const start = i;
    const ch = source[i];
    if (
      ch === "\\" &&
      (source[i + 1] === "\n" || source.slice(i + 1, i + 3) === "\r\n")
    ) {
      i += source[i + 1] === "\r" ? 3 : 2;
      emit(source.slice(start, i), "operator");
      continue;
    }
    if (/\s/.test(ch)) {
      while (i < source.length && /\s/.test(source[i])) i++;
      const ws = source.slice(start, i);
      emit(ws);
      if (/[\r\n]/.test(ws)) reset();
      continue;
    }
    // Unquoted # begins a comment only at the start of a shell word.
    if (ch === "#") {
      while (i < source.length && !/[\r\n]/.test(source[i])) i++;
      emit(source.slice(start, i), "comment");
      continue;
    }
    const op = operatorAt(source, i);
    if (op) {
      i += op.length;
      emit(op, "operator");
      if (/^[|;&()]|^&&$/.test(op)) reset();
      continue;
    }

    // Read one shell word; preserve quoted spaces and backslash escapes.
    let quote = "";
    while (i < source.length) {
      const c = source[i];
      if (c === "\\" && quote !== "'") {
        if (
          !quote &&
          (source[i + 1] === "\n" || source.slice(i + 1, i + 3) === "\r\n")
        )
          break;
        i = Math.min(i + 2, source.length);
        continue;
      }
      if (quote) {
        if (c === quote) quote = "";
        i++;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        quote = c;
        i++;
        continue;
      }
      if (/\s/.test(c) || operatorAt(source, i)) break;
      i++;
    }
    // Defensive progress for incomplete input while the user types.
    if (i === start) i++;
    const word = source.slice(start, i);
    const lower = word.toLowerCase();

    if (commandHead && /^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) {
      const equal = word.indexOf("=");
      emit(word.slice(0, equal), "argument");
      emit("=", "operator");
      emit(word.slice(equal + 1), "value");
    } else if (!optionEnd && word === "--") {
      emit(word, "flag");
      optionEnd = true;
      expectingValue = false;
    } else if (
      !optionEnd &&
      /^--?[A-Za-z0-9]/.test(word) &&
      !/^-\d+(?:\.\d+)?$/.test(word)
    ) {
      const equal = word.indexOf("=");
      if (equal > 0) {
        emit(word.slice(0, equal), "flag");
        emit("=", "operator");
        emit(word.slice(equal + 1), "value");
        expectingValue = false;
      } else {
        emit(word, "flag");
        expectingValue = valueFlags.has(word);
      }
    } else if (expectingValue) {
      emit(word, "value");
      expectingValue = false;
    } else if (commandHead) {
      emit(word, "command");
      // sudo/env are command prefixes; color the actual executable as well.
      commandHead = lower === "sudo" || lower === "env" || lower === "command";
    } else if (/^['"`$]/.test(word) || /^-?\d+(?:\.\d+)?$/.test(word)) {
      emit(word, "value");
    } else if (
      !optionEnd &&
      ((!actionSeen && verbs.has(lower)) || resources.has(lower))
    ) {
      emit(word, "argument");
      if (verbs.has(lower)) actionSeen = true;
    } else {
      emit(word);
    }
  }
  return tokens;
}
