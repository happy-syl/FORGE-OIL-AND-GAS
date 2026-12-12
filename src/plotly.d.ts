declare module 'plotly.js-dist-min' {
  import type { Config, Data, Layout, Root } from 'plotly.js';

  interface PlotlyDistMin {
    react(
      root: Root,
      data: Data[],
      layout?: Partial<Layout>,
      config?: Partial<Config>
    ): Promise<unknown>;
    purge(root: Root): void;
    Plots: {
      resize(root: Root): void;
    };
  }

  const Plotly: PlotlyDistMin;
  export default Plotly;
}
