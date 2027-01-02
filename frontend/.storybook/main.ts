import type { StorybookConfig } from "@storybook/react-vite";
export default {
  framework: "@storybook/react-vite",
  stories: ["../src/**/*.stories.tsx"],
  viteFinal(config) {
    // Keep the preview runtime in independently cacheable chunks.
    const build = (config.build ??= {});
    const options = (build.rolldownOptions ??= {});
    if (!Array.isArray(options.output)) {
      const output = (options.output ??= {});
      output.codeSplitting = {
        groups: [
          {
            name: "storybook-preview",
            test: /storybook\/dist\/preview\//,
            includeDependenciesRecursively: false,
            maxSize: 450_000,
          },
        ],
      };
    }
    return config;
  },
} satisfies StorybookConfig;
