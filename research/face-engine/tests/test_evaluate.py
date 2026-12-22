from evaluate import select_pairs


def test_pair_selection_balances_genuine_and_impostor_pairs():
    pairs = select_pairs([0, 0, 1, 1, 2, 2], max_pairs=8, seed=7)
    genuine = sum(is_genuine for _, _, is_genuine in pairs)
    impostor = len(pairs) - genuine
    assert genuine == impostor
    assert genuine > 0


def test_pair_selection_is_deterministic():
    labels = [0, 0, 1, 1, 2, 2, 3, 3]
    assert select_pairs(labels, 8, seed=19) == select_pairs(labels, 8, seed=19)


def test_pair_selection_rejects_one_identity():
    import pytest
    with pytest.raises(ValueError, match="both genuine and impostor"):
        select_pairs([0, 0, 0], max_pairs=8)
