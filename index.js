function findSublist(nums, target) {
  let map = new Map();
  map.set(0, -1);
  let count = 0;
  for (let i = 0; i < nums.length; i++) {
    count += nums[i];
    if (map.has(count - target)) {
      console.log(nums.slice(map.get(count - target) + 1, i + 1));

      return;
    }
    map.set(count, i);
  }
  console.log("no");
}

const nums = [5, -7, 1, -4, 7, 6, 1, 4, 1, 10];
const target = 15;

findSublist(nums, target);
