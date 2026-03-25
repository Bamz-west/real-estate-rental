"use client";

import {
  useGetPropertyReviewsQuery,
  useCreateReviewMutation,
  useGetAuthUserQuery,
} from "@/state/api";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";

const StarRating = ({
  rating,
  onRate,
  interactive = false,
}: {
  rating: number;
  onRate?: (r: number) => void;
  interactive?: boolean;
}) => (
  <div className="flex gap-1">
    {[1, 2, 3, 4, 5].map((star) => (
      <Star
        key={star}
        className={`w-5 h-5 ${
          star <= rating
            ? "text-yellow-400 fill-yellow-400"
            : "text-muted-foreground/40"
        } ${interactive ? "cursor-pointer hover:text-yellow-400" : ""}`}
        onClick={() => interactive && onRate?.(star)}
      />
    ))}
  </div>
);

const PropertyReviews = ({ propertyId }: { propertyId: number }) => {
  const { data: reviews = [], isLoading } = useGetPropertyReviewsQuery(propertyId);
  const { data: authUser } = useGetAuthUserQuery();
  const [createReview] = useCreateReviewMutation();

  const [showForm, setShowForm] = useState(false);
  const [newRating, setNewRating] = useState(0);
  const [newComment, setNewComment] = useState("");

  const isTenant = authUser?.userRole?.toLowerCase() === "tenant";
  const hasReviewed = reviews.some(
    (r: any) => r.tenantCognitoId === authUser?.cognitoInfo?.userId
  );

  const handleSubmit = async () => {
    if (newRating === 0) return;

    await createReview({
      propertyId,
      rating: newRating,
      comment: newComment || undefined,
    });

    setShowForm(false);
    setNewRating(0);
    setNewComment("");
  };

  if (isLoading) return null;

  return (
    <div className="my-16">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-semibold">
          Reviews ({reviews.length})
        </h2>

        {isTenant && !hasReviewed && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowForm(!showForm)}
            className="rounded-xl"
          >
            Write a Review
          </Button>
        )}
      </div>

      {/* Review Form */}
      {showForm && (
        <div className="bg-muted rounded-xl p-6 mb-6">
          <h3 className="font-medium text-foreground mb-3">Your Review</h3>

          <div className="mb-4">
            <p className="text-sm text-muted-foreground mb-2">Rating</p>
            <StarRating
              rating={newRating}
              onRate={setNewRating}
              interactive
            />
          </div>

          <textarea
            className="w-full border border-border bg-background text-foreground rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-500"
            rows={3}
            placeholder="Share your experience (optional)"
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
          />

          <div className="flex gap-2 mt-3">
            <Button
              size="sm"
              className="bg-primary-700 text-white rounded-xl"
              onClick={handleSubmit}
              disabled={newRating === 0}
            >
              Submit Review
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-xl"
              onClick={() => {
                setShowForm(false);
                setNewRating(0);
                setNewComment("");
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Reviews List */}
      {reviews.length > 0 ? (
        <div className="space-y-4">
          {reviews.map((review: any) => (
            <div key={review.id} className="border-b border-border/50 pb-4">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <p className="font-medium text-foreground">{review.tenant?.name}</p>
                  <StarRating rating={review.rating} />
                </div>
                <span className="text-sm text-muted-foreground">
                  {new Date(review.createdAt).toLocaleDateString()}
                </span>
              </div>
              {review.comment && (
                <p className="text-muted-foreground mt-2">{review.comment}</p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground">No reviews yet. Be the first to review!</p>
      )}
    </div>
  );
};

export default PropertyReviews;
