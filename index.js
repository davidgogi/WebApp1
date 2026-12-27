function func(array) {
  let maxEndingHere = array[0];
  let minEndingHere = array[0];
  let maxSoFar = array[0];
  for (let i = 1; i < array.length; i++) {
    let temp = maxEndingHere;
    maxEndingHere = Math.max(
      maxEndingHere * array[i],
      minEndingHere * array[i],
      array[i],
    );
    minEndingHere = Math.min(
      temp * array[i],
      minEndingHere * array[i],
      array[i],
    );
    maxSoFar = Math.max(maxEndingHere, maxSoFar);
  }
  return maxSoFar;
}

const array = [-6, 4, -5, 8, -10, 0, 8];

console.log(func(array));
