function func(array) {
  for (let i = 0; i < array.length; i++) {
    if (array[i] == 0) array[i] = -1;
  }
  let map = new Map();
  map.set(0, -1);
  let sum = 0;
  let chosen = [];
  for (let i = 0; i < array.length; i++) {
    sum += array[i];
    if (map.has(sum) && i - map.get(sum) > chosen.length) {
      chosen = array.slice(map.get(sum) + 1, i + 1);
    } else map.set(sum, i);
  }
  for (let i = 0; i < chosen.length; i++) {
    if (chosen[i] == -1) chosen[i] = 0;
  }
  return chosen;
}

let array = [0, 0, 1, 0, 1, 0, 0];
console.log(func(array));
