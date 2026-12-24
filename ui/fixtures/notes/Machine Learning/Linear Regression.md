---
title: Linear Regression
order: 1
updated: 2026-12-21T09:00:00.000Z
---

A straight line fitted to data: $\hat{y}=wx+b$.

# Loss

The mean squared error punishes large mistakes more than small ones.

<!-- ^mse001 -->

<!-- @mse001 -->

> [!NOTE] Annotation
> Squaring removes the sign and makes the gradient grow with the error.

$$
L = \frac{1}{n}\sum_{i=1}^{n}(\hat{y}_i - y_i)^2
$$

# Training loop

```python
for epoch in range(1000):
    error = w * x + b - y
    w -= rate * (2 * error * x).mean()
    b -= rate * (2 * error).mean()
    if epoch % 100 == 0:
        print(epoch, (error ** 2).mean())
```
