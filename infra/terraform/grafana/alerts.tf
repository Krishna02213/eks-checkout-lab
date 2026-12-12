# Two Slack alerts for payments, built from the Order Service metric checkout_payments_total
# (scraped by Alloy every 60s, see helm/monitoring/values.yaml):
#   "Payment successful" -> green Slack message
#   "Payment failed"     -> red Slack message
# Message: "A customer made a payment. Payment successful." / "A customer tried to pay. Payment failed."

# Grafana Cloud's Prometheus (where Alloy pushes the metrics).
data "grafana_data_source" "prometheus" {
  name = "grafanacloud-regalrug2358-prom"
}

locals {
  payments_dashboard = "${var.grafana_url}/d/checkout-lab-app/checkout-lab-application"

  payment_alerts = {
    success = {
      title  = "Payment successful"
      result = "success"
      emoji  = ":white_check_mark:"
      color  = "#2EB67D" # green
      text   = "A customer made a payment. Payment successful."
    }
    failure = {
      title  = "Payment failed"
      result = "failure"
      emoji  = ":x:"
      color  = "#E01E5A" # red
      text   = "A customer tried to pay. Payment failed."
    }
  }
}

# One Slack contact point per alert, so each gets its own colour. Both post to the same
# channel (the webhook decides the channel). No "resolved" follow-up messages.
resource "grafana_contact_point" "slack" {
  for_each = local.payment_alerts
  name     = "checkout-lab-slack-payment-${each.key}"

  slack {
    url                     = var.slack_webhook_url
    color                   = each.value.color
    title                   = "${each.value.emoji} ${each.value.title}"
    text                    = "{{ .CommonAnnotations.summary }}\n<${local.payments_dashboard}|Open payments dashboard>"
    disable_resolve_message = true
  }
}

resource "grafana_rule_group" "payments" {
  name             = "checkout-lab-payments"
  folder_uid       = grafana_folder.checkout_lab.uid
  interval_seconds = 60

  dynamic "rule" {
    for_each = local.payment_alerts
    content {
      name           = rule.value.title
      condition      = "B"
      for            = "0s"
      no_data_state  = "OK" # no payments = no message
      exec_err_state = "OK"
      labels = {
        project = "checkout-lab"
        payment = rule.value.result
        # Running total of payments (query C) as a label: it is different after every payment,
        # so Grafana treats each payment as a NEW alert and sends a NEW Slack message. (A label
        # that can repeat, like "1 payment", would be deduplicated and the message never sent.)
        total = "{{ printf \"%.0f\" $values.C.Value }}"
      }
      annotations = {
        summary = rule.value.text
      }
      # Send straight to this alert's Slack contact point (the stack's notification policy tree is not touched).
      # Messages are event-only: one per payment event, no repeats.
      notification_settings {
        contact_point  = grafana_contact_point.slack[rule.key].name
        group_by       = ["..."] # every alert (= every payment count) gets its own message
        group_wait     = "0s"
        group_interval = "1m"
        # An alert only stays firing ~2 minutes, so this never causes a repeat; it just lets a
        # total seen before a pod restart (counters reset) be announced again later.
        repeat_interval = "10m"
      }

      # A: how many payments with this result in the last 2 minutes.
      data {
        ref_id         = "A"
        datasource_uid = data.grafana_data_source.prometheus.uid
        relative_time_range {
          from = 600
          to   = 0
        }
        model = jsonencode({
          refId   = "A"
          instant = true
          # Exact count: counter now minus counter 2 minutes ago, per pod (a pod restart resets
          # its counter, so negatives are clamped to 0). increase() would extrapolate (1 -> 1.6).
          expr = "sum(clamp_min(checkout_payments_total{cluster=\"checkout-lab\", result=\"${rule.value.result}\"} - checkout_payments_total{cluster=\"checkout-lab\", result=\"${rule.value.result}\"} offset 2m, 0))"
        })
      }

      # C: running total of payments with this result (only used for the "total" label).
      data {
        ref_id         = "C"
        datasource_uid = data.grafana_data_source.prometheus.uid
        relative_time_range {
          from = 600
          to   = 0
        }
        model = jsonencode({
          refId   = "C"
          instant = true
          expr    = "sum(checkout_payments_total{cluster=\"checkout-lab\", result=\"${rule.value.result}\"})"
        })
      }

      # B: fire when A > 0 (at least one payment).
      data {
        ref_id         = "B"
        datasource_uid = "__expr__"
        relative_time_range {
          from = 0
          to   = 0
        }
        model = jsonencode({
          refId      = "B"
          type       = "threshold"
          expression = "A"
          conditions = [{ evaluator = { type = "gt", params = [0] } }]
        })
      }
    }
  }
}
