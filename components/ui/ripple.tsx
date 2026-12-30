import React, { type ComponentPropsWithoutRef, type CSSProperties } from "react";

interface RippleProps extends ComponentPropsWithoutRef<"div"> {
  /** The size of the main circle in pixels. */
  mainCircleSize?: number;
  /** The opacity of the main circle. */
  mainCircleOpacity?: number;
  /** The number of ripple circles to render. */
  numCircles?: number;
}

export const Ripple = React.memo(function Ripple({
  mainCircleSize = 210,
  mainCircleOpacity = 0.3,
  numCircles = 10,
  className,
  ...props
}: RippleProps) {
  const mergedClassName = [
    "pointer-events-none absolute inset-0 overflow-hidden select-none",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div aria-hidden="true" className={mergedClassName} {...props}>
      {Array.from({ length: numCircles }, (_, i) => {
        const size = mainCircleSize + i * 160;
        const opacity = Math.max(0.06, mainCircleOpacity - i * 0.024);
        const animationDelay = `${i * 0.06}s`;

        return (
          <div
            key={i}
            className="animate-ripple absolute rounded-full border shadow-xl motion-reduce:animate-none"
            style={
              {
                "--i": i,
                width: `${size}px`,
                height: `${size}px`,
                opacity,
                animationDelay,
                backgroundColor: "rgba(92, 107, 42, 0.25)",
                borderStyle: "solid",
                borderWidth: "1px",
                borderColor: "rgba(92, 107, 42, 0.65)",
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%) scale(1)",
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
});

Ripple.displayName = "Ripple";
