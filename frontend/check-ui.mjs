// Check only JSX controls and imports. Layout and semantic HTML remain available.
import { parse } from "@babel/parser";
import { globSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";

const controls = new Set([
  "button",
  "textarea",
  "input",
  "select",
  "label",
  "dialog",
  "table",
  "progress",
  "fieldset",
  "legend",
  "details",
  "summary",
]);
const violations = [];
const catalog = new Set(
  globSync("*.stories.tsx", { cwd: "src/components/catalog" }).map((file) =>
    file.split(".")[0].toLowerCase(),
  ),
);
for (const file of globSync("*.tsx", { cwd: "src/components/ui" })) {
  if (!catalog.has(file.slice(0, -4).replaceAll("-", "").toLowerCase())) {
    violations.push(
      file + " cần ví dụ Storybook trong src/components/catalog.",
    );
  }
}
for (const file of globSync("src/**/*.{jsx,tsx,ts,js}")) {
  if (!relative(resolve("src/components/ui"), file).startsWith("..")) continue;
  const ast = parse(readFileSync(file, "utf8"), {
    sourceType: "module",
    plugins: ["typescript", "jsx"],
  });
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "JSXAttribute" &&
      node.name.name === "type" &&
      ["date", "datetime-local"].includes(node.value?.value) &&
      !file.endsWith("/shared/DatePicker.tsx")
    )
      violations.push(file + " cần dùng DatePicker hoặc DateTimeField.");
    if (node.type === "JSXOpeningElement" && controls.has(node.name.name)) {
      violations.push(
        file +
          ":" +
          node.loc.start.line +
          " dùng <" +
          node.name.name +
          "> trực tiếp. Hãy dùng component trong components/ui.",
      );
    }
    if (
      node.type === "ImportDeclaration" &&
      /^(@base-ui\/|radix-ui|@radix-ui\/|react-day-picker)/.test(
        node.source.value,
      )
    ) {
      violations.push(
        file +
          ":" +
          node.loc.start.line +
          " cần nhập từ components/ui thay cho " +
          node.source.value,
      );
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else if (child?.type) visit(child);
    }
  }
  visit(ast.program);
}
if (violations.length) {
  console.error(violations.join("\n"));
  process.exitCode = 1;
} else console.log("UI checks passed");
