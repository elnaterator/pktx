# CloudWatch Log Group for Lambda function logs.
# Must be created before the Lambda function to ensure the retention policy
# is set from the start (otherwise Lambda auto-creates the group with no retention).
resource "aws_cloudwatch_log_group" "lambda" {
  #checkov:skip=CKV_AWS_338:1-year retention is cost-prohibitive for a personal app; 7–14 days is sufficient for debugging (research Decision 4)
  #checkov:skip=CKV_AWS_158:KMS CMK encryption for log groups adds cost/complexity without meaningful benefit for a personal app
  name              = "/aws/lambda/${var.lambda_function_name}"
  retention_in_days = var.log_retention_days

  tags = var.tags
}

# CloudWatch alarm that fires when Lambda error count >= threshold in one period.
# treat_missing_data = notBreaching prevents spurious alarms when the function
# has not been invoked (no data points in the evaluation window).
resource "aws_cloudwatch_metric_alarm" "errors" {
  alarm_name          = "${var.lambda_function_name}-errors"
  alarm_description   = "Lambda error rate for ${var.lambda_function_name} exceeded threshold"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = var.alarm_period_seconds
  statistic           = "Sum"
  threshold           = var.error_threshold
  treat_missing_data  = "notBreaching"

  dimensions = {
    FunctionName = var.lambda_function_name
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]

  tags = var.tags
}

# Alarm notifications go to an SNS topic, and from there to the owner's email
# (alert_email; the subscription must be confirmed once from the inbox).
# CloudWatch cannot publish to a topic encrypted with the AWS-managed aws/sns
# key, so the topic gets its own CMK that the CloudWatch service may use.
data "aws_caller_identity" "current" {}

resource "aws_kms_key" "alerts" {
  description             = "Encrypts the ${var.lambda_function_name} alert topic"
  deletion_window_in_days = 7
  enable_key_rotation     = true
  tags                    = var.tags

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AllowRootAccountFullAccess"
        Effect    = "Allow"
        Principal = { AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root" }
        Action    = "kms:*"
        Resource  = "*"
      },
      {
        Sid       = "AllowCloudWatchAlarmsToPublish"
        Effect    = "Allow"
        Principal = { Service = "cloudwatch.amazonaws.com" }
        Action    = ["kms:Decrypt", "kms:GenerateDataKey*"]
        Resource  = "*"
        Condition = {
          StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id }
        }
      },
    ]
  })
}

resource "aws_sns_topic" "alerts" {
  name              = "${var.lambda_function_name}-alerts"
  kms_master_key_id = aws_kms_key.alerts.arn
  tags              = var.tags
}

resource "aws_sns_topic_subscription" "alert_email" {
  count     = var.alert_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}
