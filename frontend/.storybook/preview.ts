import { themes, applyTheme } from "../src/styles/themes";
import type { Preview } from "@storybook/react-vite";
import "../src/styles/tokens.css";
export default {
  parameters: { layout: "padded", backgrounds: { disable: true } },
  globalTypes: {
    theme: {
      description: "Giao diện",
      toolbar: {
        icon: "paintbrush",
        dynamicTitle: true,
        items: themes.map(([value, title]) => ({ value, title })),
      },
    },
  },
  initialGlobals: { theme: "system" },
  decorators: [
    (Story, context) => {
      document.documentElement.lang = "vi";
      applyTheme(context.globals.theme);
      return Story();
    },
  ],
} satisfies Preview;
