import React, { memo, useEffect, useRef } from 'react';
import { dataLink } from '../fx/dataLink';

/** Canvas above the windows, below the bars. Never takes pointer input. */
export const DataLinkLayer: React.FC = memo(function DataLinkLayer() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    dataLink.attach(ref.current);
    return () => dataLink.attach(null);
  }, []);

  return <canvas ref={ref} className="bw-datalink-layer" aria-hidden="true" />;
});
