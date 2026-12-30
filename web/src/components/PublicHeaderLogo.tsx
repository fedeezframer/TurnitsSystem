import * as React from "react";
import "./PublicHeaderLogo.css";

export function PublicHeaderLogo({ src, name, fallback }: {
  src?: string | null;
  name: string;
  fallback: React.ReactNode;
}) {
  const [failedSource, setFailedSource] = React.useState<string>();
  if (!src || src === failedSource) return <>{fallback}</>;
  return <img className="turnits-public-header-logo" src={src} alt={name}
    onError={() => setFailedSource(src)} />;
}
