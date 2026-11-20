-- Ảnh phụ của SP: ô 2–5 (ô 1 = ảnh chính nằm ở product.image_url).
CREATE TABLE "product_extra_image" (
    "product_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "image_url" TEXT NOT NULL,
    "thumb_url" TEXT NOT NULL,

    CONSTRAINT "product_extra_image_pkey" PRIMARY KEY ("product_id","position"),
    CONSTRAINT "product_extra_image_position_check" CHECK ("position" BETWEEN 2 AND 5)
);

ALTER TABLE "product_extra_image" ADD CONSTRAINT "product_extra_image_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
