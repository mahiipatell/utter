// On a computer the whole app is drawn at 75%. The same rule is at the end of style.css.
export const scale = () => (matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)').matches ? 0.75 : 1);
