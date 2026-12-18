const A = [1, 2, 3, 4];

function findCombinations(k, out, i) {
  if (k === 0) {
    console.log(out);
    return;
  }

  for (let j = i; j < A.length; j++) {
    findCombinations(k - 1, [...out, A[j]], j);
  }
}

const subarrays = new Set();

findCombinations(3, [], 0);
