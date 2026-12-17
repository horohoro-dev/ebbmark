# 不正な問題の例

各問題の下のコメントに、除外される理由コードを書いています。

## タイトルだけで ID がない
<!-- 除外理由: missing_id -->

問題文

### 答え
答え

## [bad id] ID に空白がある
<!-- 除外理由: invalid_id -->

問題文

### 答え
答え

## [inv-001]
<!-- 除外理由: missing_title -->

問題文

### 答え
答え

## [inv-002] 問題文がない
<!-- 除外理由: missing_prompt -->

- [x] A
- [ ] B

## [inv-003] 正解がない
<!-- 除外理由: no_correct_choice -->

正しいものを選んでください。

- [ ] A
- [ ] B

## [inv-004] 答えがない
<!-- 除外理由: missing_answer -->

選択肢も答えもない問題です。

## [inv-005] 選択肢が1つだけ
<!-- 除外理由: too_few_choices -->

問題文

- [x] A

## [inv-006] 画像が見つからない
<!-- 除外理由: image_not_found -->

![存在しない画像](images/not-exist.png)

### 答え
答え

## [inv-007] ワークスペースの外の画像
<!-- 除外理由: image_outside_workspace -->

![外の画像](../../outside.png)

### 答え
答え

## [inv-008] 選択問題に答えの節がある
<!-- 除外理由: answer_with_choices -->

問題文

- [x] A
- [ ] B

### 答え
A

## [inv-009] type の指定が違う
<!-- type: radio -->

問題文（除外理由: unknown_type）

- [x] A
- [ ] B

## [inv-010] 重複した ID（1つ目）
<!-- 除外理由: duplicate_id -->

問題文

### 答え
答え
