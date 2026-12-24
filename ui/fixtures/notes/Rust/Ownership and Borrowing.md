---
title: Ownership and Borrowing
order: 1
updated: 2026-12-20T09:00:00.000Z
---

Every value has **one owner**. When the owner goes out of scope, the value is dropped. ==Moving is the default==, copying is opt-in.

# Comparing values

`==` compares contents, so `a == b` can be true for two different allocations.

```rust
fn main() {
    let a = String::from("atlas");
    let b = a.clone();
    println!("{}", a == b && b == a);          // true, same contents
    println!("{}", a.as_ptr() == b.as_ptr());  // false, two allocations
}
```

# Borrowing rules

| Borrow | How many at once | Can change the value |
| --- | --- | --- |
| `&T` | any number | no |
| `&mut T` | one | yes |

> [!TIP]
> Read a compiler error from the first line: it names the borrow that is still alive.

# Common mistakes

1. Using a value after moving it
2. Returning a reference to a local variable, which is dropped when the function returns
