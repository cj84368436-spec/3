import Svg, { Path } from "react-native-svg";
const paths = {
  back: "M28 16L5 16M15 6L4 16 15 26",
  flash: "M19 2L6 19 15 18 14 30 26 13 18 14Z",
  film: "M4 7Q4 3 12 3T20 7L21 27Q14 31 5 28Z M4 7Q10 10 20 7 M20 10L28 10 29 23 21 24 M9 3V1H15V3",
  album:
    "M3 8Q3 4 8 4L26 5Q30 5 30 10L29 25Q29 28 24 28L6 27Q2 27 3 22Z M4 23L12 16 16 19 22 13 29 20 M10 10a1 1 0 1 0 .1 0",
  flip: "M2 13Q13 -7 29 10M29 6L29 11 25 10 M30 19Q18 39 3 21M3 26L3 20 7 21",
  book: "M16 7Q8 3 2 6L3 27Q10 24 16 27Q23 23 30 26L29 5Q22 3 16 7L16 27",
  save: "M16 3L16 20M10 14L16 20 22 14M5 24L5 28 27 28 27 24",
  share: "M16 20L16 3M10 9L16 3 22 9M9 13H5V28H27V13H23",
  pen: "M4 28L6 20 23 3 29 9 12 26Z M7 20L12 25M19 8L25 13",
  camera:
    "M2 12Q2 9 5 9H10L12 5H20L22 9H28Q31 9 30 24Q30 28 26 28H6Q2 28 2 24Z M22 18a6 6 0 1 0 0 .1",
  settings:
    "M13 2H19L20 5 24 6 26 5 29 10 27 13 30 16 29 21 26 22 24 27 19 26 17 30 12 29 11 26 6 26 5 22 2 20 3 15 6 13 4 9 9 5 12 6Z M20 16a4 4 0 1 0 0 .1",
  rays: "M4 26L13 25M7 14L16 17M18 5L22 11",
  line: "M2 20Q28 12 60 13M3 23L58 15",
};
export type IconName = keyof typeof paths;
export function Icon({
  name,
  size = 26,
  blue = false,
}: {
  name: IconName;
  size?: number;
  blue?: boolean;
}) {
  return (
    <Svg
      width={size}
      height={name === "line" ? 20 : size}
      viewBox={name === "line" ? "0 0 62 25" : "0 0 32 32"}
    >
      <Path
        d={paths[name]}
        fill="none"
        stroke={blue ? "#529eff" : "#191919"}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
