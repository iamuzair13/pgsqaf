import { MainLayout } from "@/libraries/components/layout/MainLayout"
import { ReviewDetail } from "@/libraries/components/reviews/ReviewDetail"

interface Props {
  params: Promise<{ submissionId: string }>
}

export default async function ReviewDetailPage({ params }: Props) {
  const { submissionId } = await params
  return (
    <MainLayout>
      <ReviewDetail submissionId={Number(submissionId)} />
    </MainLayout>
  )
}
