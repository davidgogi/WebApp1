function func(array) {
  let index1 = 0;
  while (index1 < array.length - 1 && array[index1 + 1] > array[index1]) {
    index1++;
  }
  let index2 = index1 + 1;
  while (index2 < array.length - 1 && array[index2 + 1] < array[index2]) {
    index2++;
  }
  return array.slice(0, index2 + 1);
}

let array = [3, 5, 8, 4, 5, 9, 10, 8, 5, 3, 4];
console.log(func(array));
