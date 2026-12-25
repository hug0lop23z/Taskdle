// Exige intención horizontal y descarta gestos diagonales de desplazamiento.
export function swipeAction(dx,dy,width) {
  if (Math.abs(dx)<Math.max(72,width*.26) || Math.abs(dx)<Math.abs(dy)*2) return null;
  return dx>0 ? 'complete' : 'delete';
}
