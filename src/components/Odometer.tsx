import React from 'react';

/** Text whose digits roll to their new value, the leftmost ones last */
export const Odometer: React.FC<{ text: string }> = ({ text }) => (
  <span className="bw-odo" role="img" aria-label={text}>
    {[...text].map((char, i) => {
      // Counted from the right: digits keep their place when the number gets longer
      const place = text.length - i;
      if (!/\d/.test(char)) return <span key={`s${place}`}>{char}</span>;
      return (
        <span key={place} className="bw-odo-digit">
          <span className="bw-odo-strip" style={{ transform: `translateY(${-10 * Number(char)}%)`, transitionDelay: `${place * 34}ms` }}>
            {'0123456789'.split('').map((d) => (
              <span key={d}>{d}</span>
            ))}
          </span>
        </span>
      );
    })}
  </span>
);
