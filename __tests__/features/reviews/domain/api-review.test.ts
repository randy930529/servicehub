import { describe, expect, test } from "@jest/globals";

import { toReview } from "@/features/reviews/domain/use-cases";

/**
 * The two optional fields, which is where this mapper can lie.
 *
 * A review with no comment has to come back as `null`, not `undefined`: the
 * card asks "is there a comment?" and renders one when there is, so the
 * difference between the two is the difference between a clean card and the
 * word "undefined" printed on it.
 */

const BASE = {
  _id: "rev_1",
  serviceId: "svc_1",
  authorName: "Randy",
  rating: 5,
};

describe("toReview", () => {
  test("keeps a comment and a date when the API sends them", () => {
    const review = toReview({
      ...BASE,
      comment: "Muy bien",
      createdAt: "2026-12-15T10:00:00.000Z",
    });

    expect(review.comment).toBe("Muy bien");
    expect(review.createdAt).toBe("2026-12-15T10:00:00.000Z");
  });

  test("turns a missing comment into null, not undefined", () => {
    const review = toReview(BASE);

    expect(review.comment).toBeNull();
    expect(review.createdAt).toBeNull();
  });

  test("treats an explicit null the same as absent", () => {
    const review = toReview({ ...BASE, comment: null, createdAt: null });

    expect(review.comment).toBeNull();
    expect(review.createdAt).toBeNull();
  });

  test("renames _id to id and keeps the rest", () => {
    const review = toReview(BASE);

    expect(review.id).toBe("rev_1");
    expect(review.rating).toBe(5);
    expect(review.authorName).toBe("Randy");
  });
});
