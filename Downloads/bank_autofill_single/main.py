import os
import hashlib
import requests
from flask import Flask, request, redirect, jsonify, render_template
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

KEY = os.getenv("EASEBUZZ_KEY")
SALT = os.getenv("EASEBUZZ_SALT")
ENV = os.getenv("EASEBUZZ_ENV", "test")

print("KEY:", KEY)
print("SALT:", SALT[:4] + "****")

if ENV == "prod":
    BASE_URL = "https://pay.easebuzz.in"
else:
    BASE_URL = "https://testpay.easebuzz.in"


def generate_payment_hash(data):
    hash_string = (
        f"{KEY}|{data['txnid']}|{data['amount']}|{data['productinfo']}|"
        f"{data['firstname']}|{data['email']}|||||||||||{SALT}"
    )
    return hashlib.sha512(hash_string.encode("utf-8")).hexdigest()


def verify_response_hash(data):
    hash_string = (
        f"{SALT}|{data.get('status')}|||||||||||"
        f"{data.get('email')}|{data.get('firstname')}|{data.get('productinfo')}|"
        f"{data.get('amount')}|{data.get('txnid')}|{KEY}"
    )
    calculated_hash = hashlib.sha512(hash_string.encode("utf-8")).hexdigest()
    received_hash = data.get("hash")
    return calculated_hash == received_hash


@app.route("/", methods=["GET"])
def index():
    return render_template("index.html")


@app.route("/pay", methods=["POST"])
def initiate_payment():
    txnid = "TXN" + str(int(__import__("time").time()))

    data = {
        "key": KEY,
        "txnid": txnid,
        "amount": request.form.get("amount", "1.00"),
        "productinfo": request.form.get("productinfo", "Demo Product"),
        "firstname": request.form.get("firstname", "Customer"),
        "email": request.form.get("email", "test@example.com"),
        "phone": request.form.get("phone", "9999999999"),
        "surl": request.host_url.rstrip("/") + "/payment/success",
        "furl": request.host_url.rstrip("/") + "/payment/failure",
        "udf1": "",
        "udf2": "",
        "udf3": "",
        "udf4": "",
        "udf5": "",
    }

    data["hash"] = generate_payment_hash(data)

    response = requests.post(
        f"{BASE_URL}/payment/initiateLink",
        data=data,
        timeout=20
    )

    result = response.json()

    if result.get("status") == 1:
        access_key = result["data"]
        return redirect(f"{BASE_URL}/pay/{access_key}")

    return jsonify(result), 400


@app.route("/payment/success", methods=["POST"])
def payment_success():
    data = request.form.to_dict()

    if not verify_response_hash(data):
        return jsonify({
            "status": "error",
            "message": "Invalid hash. Payment response not trusted."
        }), 400

    return render_template(
        "success.html",
        txnid=data.get("txnid"),
        amount=data.get("amount"),
        easepayid=data.get("easepayid"),
        payment_status=data.get("status", "success"),
    )


@app.route("/payment/failure", methods=["POST"])
def payment_failure():
    data = request.form.to_dict()

    return render_template(
        "failure.html",
        txnid=data.get("txnid"),
        amount=data.get("amount"),
        payment_status=data.get("status", "failed"),
    )


if __name__ == "__main__":
    app.run(debug=True, port=5000)
