-- Initial food library, taken from weight-loss-plan.md v2.1 (section 5).
-- Values are per 100 g / 100 ml of the cooked or ready-to-eat food.
-- verified = 1 only where the plan cites a package label; everything else is an estimate.
-- source / notes are user-facing, so they are written in Chinese.
INSERT INTO foods
  (name, category, basis, kcal, protein, carbs, fat, unit_name, unit_amount, default_amount, cold_ok, slots, verified, source, notes, track_stock, stock_amount)
VALUES
  -- Protein
  ('希腊酸奶（盒马零脂零乳糖）', 'protein', 'g', 59, 10, 4.8, 0, '盒', 400, 400, 1, NULL, 1, '包装', NULL, 1, 0),
  ('即食牛肉（盒马工坊）', 'protein', 'g', 129, 24.5, 1.9, 2.6, '包', 150, 150, 1, NULL, 1, '包装', '碳水由热量反推', 0, 0),
  ('即食卤鸡腿（盒马工坊）', 'protein', 'g', 146, 21.7, 0, 6.6, '包', 170, 170, 1, NULL, 0, '计划 v2.1', '脂肪由热量反推', 0, 0),
  ('水煮牛肉（熟）', 'protein', 'g', 192, 25, 0, 10.2, NULL, NULL, 100, 0, NULL, 0, '计划 v2.1', '脂肪由热量反推；很瘦的部位会更低', 0, 0),
  ('虾仁（熟）', 'protein', 'g', 70, 15, 0, 1.1, NULL, NULL, 150, 0, NULL, 0, '计划 v2.1', '待拍包装复核（旧数据 67 / 83.5）', 0, 0),
  ('老豆腐', 'protein', 'g', 90, 10, 2, 4.7, NULL, NULL, 120, 0, NULL, 0, '计划 v2.1', '碳水和脂肪为估算', 0, 0),
  ('鸡蛋（全蛋）', 'protein', 'g', 144, 13, 1, 10, '个', 54, 54, 1, NULL, 0, '计划 v2.1', '1 个约 78 kcal / 7 g 蛋白', 0, 0),
  ('茶叶蛋', 'protein', 'g', 144, 13, 1.5, 10, '个', 54, 54, 1, NULL, 0, '通用值', '同水煮蛋，钠偏高', 0, 0),
  ('鸡蛋白', 'protein', 'g', 50, 10.3, 0.7, 0.2, '个', 35, 70, 0, NULL, 0, '计划 v2.1', NULL, 0, 0),
  ('鸭蛋（全蛋）', 'protein', 'g', 156, 13.3, 1, 11.5, '个', 90, 90, 1, NULL, 0, '计划 v2.1', '可批量煮', 0, 0),
  ('三文鱼（去皮）', 'protein', 'g', 200, 17.8, 0, 14.3, NULL, NULL, 130, 0, NULL, 0, '计划 v2.1', 'Member''s Mark 智利；空气炸锅 190° 10 分钟', 0, 0),
  -- Carbs
  ('藜麦鹰嘴豆（熟，各半）', 'carb', 'g', 142, 6.7, 24.4, 2.4, '份', 232, 120, 0, NULL, 0, '估算', '1 份 = 周末一锅的 1/5，约 330 kcal；煮好整锅称重 ÷ 5 才是准确克数', 0, 0),
  ('米饭（熟）', 'carb', 'g', 116, 2.6, 25.9, 0.3, NULL, NULL, 100, 0, NULL, 0, '计划 v2.1', NULL, 0, 0),
  ('燕麦（干）', 'carb', 'g', 380, 13, 60, 7, NULL, NULL, 50, 1, 'breakfast,snack', 0, '通用值', '周末早餐', 0, 0),
  ('脱脂奶粉', 'dairy', 'g', 360, 35, 52, 1, NULL, NULL, 20, 1, 'breakfast,snack', 0, '通用值', NULL, 0, 0),
  ('种籽吐司（盒马十重种籽酸种）', 'carb', 'g', 208, 12.1, 30, 6, '片', 38, 38, 1, NULL, 0, '计划 v2.1', '1 片 79 kcal / 4.6 g；碳水和脂肪为估算', 0, 0),
  ('全麦吐司', 'carb', 'g', 250, 7.7, 45, 3.5, '片', 52, 52, 1, NULL, 0, '计划 v2.1', '1 片 130 kcal；碳水和脂肪为估算', 0, 0),
  ('贝果（七重种籽酸种）', 'carb', 'g', 250, 8.3, 45, 3, '半个', 42, 42, 1, NULL, 0, '计划 v2.1', '半个 105 kcal；还没有每 100g 的包装数据', 0, 0),
  ('香蕉', 'fruit', 'g', 89, 1.1, 22.8, 0.3, '根', 135, 135, 1, 'snack,preworkout,breakfast', 0, '通用值', '1 根约 120 kcal；练前快碳', 0, 0),
  ('苹果', 'fruit', 'g', 52, 0.3, 14, 0.2, NULL, NULL, 150, 1, NULL, 0, '通用值', NULL, 0, 0),
  ('红薯（熟）', 'carb', 'g', 86, 1.6, 20, 0.1, NULL, NULL, 150, 0, NULL, 0, '通用值', NULL, 0, 0),
  -- Vegetables
  ('西兰花（水煮）', 'veg', 'g', 35, 2.4, 7.2, 0.4, NULL, NULL, 250, 1, NULL, 0, '通用值', NULL, 0, 0),
  ('混合蔬菜', 'veg', 'g', 27.5, 1.5, 4.5, 0.3, NULL, NULL, 200, 1, NULL, 0, '计划 v2.1', '200g 约 55 kcal / 3 g 蛋白', 0, 0),
  -- Fat / flavour
  ('牛油果', 'fat', 'g', 134, 2, 8.5, 13, NULL, NULL, 100, 1, NULL, 0, '包装', '通用值约 160', 0, 0),
  ('每日坚果', 'fat', 'g', 633, 16.7, 20, 55, '份', 30, 30, 1, 'snack', 0, '计划 v2.1', '30g 约 190 kcal；三大营养素为估算', 0, 0),
  ('混合种籽', 'fat', 'g', 550, 20, 20, 45, NULL, NULL, 10, 1, NULL, 0, '计划 v2.1', '10g = 55 kcal', 0, 0),
  ('切达奶酪（Barber''s 1833）', 'fat', 'g', 413, 25, 1.3, 34, NULL, NULL, 15, 1, NULL, 0, '计划 v2.1', '周末', 0, 0),
  ('黑巧 78%', 'snack', 'g', 580, 8, 35, 43, '块', 5, 25, 1, 'snack', 0, '通用值', '每块重量是估的', 0, 0),
  -- Drinks
  ('脱脂牛奶', 'dairy', 'ml', 35, 3.5, 5, 0.1, NULL, NULL, 200, 1, NULL, 0, '计划 v2.1', NULL, 0, 0),
  ('全脂牛奶（每日鲜语 4.0）', 'dairy', 'ml', 82, 4, 5, 4.6, '瓶', 250, 250, 1, NULL, 1, '包装', '342 kJ / 100ml', 0, 0);
