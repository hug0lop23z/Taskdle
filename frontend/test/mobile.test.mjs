import test from 'node:test';
import assert from 'node:assert/strict';
import {swipeAction} from '../public/scripts/gesture.mjs';

test('deslizar a la derecha completa y a la izquierda pide eliminar',()=>{
  assert.equal(swipeAction(100,10,360),'complete');
  assert.equal(swipeAction(-100,10,360),'delete');
});
test('desplazamientos verticales, diagonales y toques breves no cambian tareas',()=>{
  for (const [dx,dy] of [[15,0],[-60,0],[90,170],[-115,80],[0,300]]) {
    assert.equal(swipeAction(dx,dy,290),null);
  }
});
test('el umbral se ajusta al ancho de la tarjeta',()=>{
  assert.equal(swipeAction(100,0,700),null);
  assert.equal(swipeAction(200,0,700),'complete');
});
