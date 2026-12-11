const arr = [2, 3, 4, 5];

function findProduct(left, i) {
  if (i === arr.length) {
    return 1;
  }

  const curr = arr[i];

  const right = findProduct(left * arr[i], i + 1);

  arr[i] = left * right;

  return curr * right;
}

const n = arr.length;

findProduct(1, 0);

console.log(arr);
