function func(X, Y) {
  for (let i = 0; i < X.length; i++) {
    if (X[i] != 0) {
      let index = i;
      while (index >= 1 && X[index - 1] == 0) {
        index--;
      }
      X[index] = X[i];
      X[i] = 0;
    }
  }
  let index0 = X.length - 1;
  let indexX = X.length - Y.length - 1;
  let indexY = Y.length - 1;

  while (indexX >= 0 && indexY >= 0) {
    if (Y[indexY] > X[indexX]) {
      X[index0--] = Y[indexY--];
    } else {
      X[index0] = X[indexX];
      X[indexX] = 0;
      indexX--;
      index0--;
    }
  }
  while (indexY >= 0) {
    X[index0--] = Y[indexY--];
  }

  return X;
}

X = [0, 2, 0, 3, 0, 5, 6, 0, 0];
Y = [1, 8, 9, 10, 15];

console.log(func(X, Y));
