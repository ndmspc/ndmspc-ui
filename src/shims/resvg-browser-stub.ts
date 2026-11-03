// Stands in for jsroot's optional, Node-only `@resvg/resvg-js` dependency in the browser bundle.
export class Resvg {
  constructor() {
    throw new Error(
      "@resvg/resvg-js is a Node.js-only dependency and is not available in the browser.",
    );
  }
}

export const renderAsync = async () => {
  throw new Error(
    "@resvg/resvg-js is a Node.js-only dependency and is not available in the browser.",
  );
};

export class BBox {}
export class RenderedImage {}
