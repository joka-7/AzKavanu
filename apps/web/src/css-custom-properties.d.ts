import 'react';

// Lets `style={{ '--track': colour }}` type-check without a cast: React's CSSProperties lists no custom properties.
declare module 'react' {
  interface CSSProperties {
    [property: `--${string}`]: string;
  }
}
